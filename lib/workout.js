// Today's workout from the GymDogs API (Azure Functions → Cosmos DB).
// Reads the same endpoint the GymDogs app uses:
//   GET {GYMDOGS_API}/workoutPlans?userId={GYMDOGS_USER_ID}
//   header x-functions-key: {GYMDOGS_API_KEY}
// Settings (environment variables / GitHub secrets):
//   GYMDOGS_API_KEY   the app's NEXT_PUBLIC_PLANS_API_KEY value (required)
//   GYMDOGS_USER_ID   your GymDogs user id (required)
//   GYMDOGS_API       optional, defaults to the live API below
//   GYMDOGS_WEEKPLAN  optional path to GymDogs' week plan (see scripts/prepare-gymdogs.js)
import { cached } from './cache.js';

const DEFAULT_API = 'https://gymdogs-api-g9d0gve4angygdcj.newzealandnorth-01.azurewebsites.net/api';
const TZ = 'Pacific/Auckland';
const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export function isConfigured(env = process.env) {
  return Boolean(env.GYMDOGS_API_KEY && env.GYMDOGS_USER_ID);
}

/** Today in Auckland: { iso: 'YYYY-MM-DD', dayName: 'monday' }. */
export function nzToday(now = new Date()) {
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now);
  const weekday = new Intl.DateTimeFormat('en-NZ', { timeZone: TZ, weekday: 'long' }).format(now).toLowerCase();
  return { iso, dayName: DAY_NAMES.includes(weekday) ? weekday : DAY_NAMES[now.getDay()] };
}

/** Same rule as GymDogs' pickPlan(): list or single plan → one session or null. */
export function pickPlan(data, dayName) {
  if (!data) return null;
  const plan = Array.isArray(data) ? data[0] : data;
  if (!plan || typeof plan !== 'object') return null;
  const chosen = plan.schedule?.[dayName] || plan.sessions?.[0] || plan;
  return chosen && Array.isArray(chosen.exercises) ? chosen : null;
}

function setsText(ex) {
  const sets = ex?.sets ?? '';
  const reps = ex?.reps ?? '';
  if (sets !== '' && reps !== '') return `${sets} × ${reps}`;
  return String(sets || reps || '');
}

/**
 * Turn a GymDogs session into what the screen shows. Like the GymDogs home
 * screen, a session only counts as today's if it's dated today — otherwise
 * it's a rest day.
 */
export function toWorkout(session, todayIso) {
  if (!session || (session.date && session.date !== todayIso)) {
    return { name: 'Rest day', minutes: null, focus: null, exercises: [], restDay: true };
  }
  const minutes = Number(session.duration);
  return {
    name: String(session.name || 'Today’s session'),
    minutes: Number.isFinite(minutes) && minutes > 0 ? minutes : null,
    focus: session.focus || session.tag || null,
    exercises: session.exercises.slice(0, 8)
      .map((e) => ({ name: String(e?.name ?? ''), sets: setsText(e) }))
      .filter((e) => e.name),
    restDay: false,
  };
}

// GymDogs' 5-day week plan (rotation + one-off swaps) lives in the GymDogs app
// code, not the API. The publish job copies it in (scripts/prepare-gymdogs.js)
// and points GYMDOGS_WEEKPLAN at it, so Vision always matches the app.
export async function loadWeekPlan(env = process.env) {
  if (!env.GYMDOGS_WEEKPLAN) return null;
  try {
    const { pathToFileURL } = await import('node:url');
    return await import(pathToFileURL(env.GYMDOGS_WEEKPLAN).href);
  } catch (err) {
    console.warn(`GymDogs week plan not loaded: ${err.message}`);
    return null;
  }
}

/** A day from the week plan, shaped like a published session. */
export function fromWeekPlan(day) {
  if (!day || day.rest || !Array.isArray(day.exercises)) {
    return { name: 'Rest day', minutes: null, focus: null, exercises: [], restDay: true };
  }
  return {
    name: `${day.name} Day`,
    minutes: null,
    focus: day.focus || null,
    exercises: day.exercises.slice(0, 8)
      .map((e) => ({ name: String(e?.name ?? ''), sets: setsText(e) }))
      .filter((e) => e.name),
    restDay: false,
  };
}

/**
 * Same rule as the GymDogs home screen: a session published for today wins
 * (unless it's a stale week-plan publish); otherwise today's week-plan day.
 */
export function chooseWorkout(session, iso, weekPlan) {
  const stale = Boolean(weekPlan?.isStaleWeekPublish?.(session, iso));
  if (session && session.date === iso && !stale) return toWorkout(session, iso);
  if (weekPlan?.planForDate) return fromWeekPlan(weekPlan.planForDate(iso));
  return toWorkout(null, iso);
}

export async function getWorkout(env = process.env, now = new Date(), deps = {}) {
  if (!isConfigured(env)) return null;
  const { iso, dayName } = nzToday(now);
  return cached(`workout:${iso}`, 10 * 60_000, async () => {
    const weekPlan = 'weekPlan' in deps ? deps.weekPlan : await loadWeekPlan(env);
    const base = (env.GYMDOGS_API || DEFAULT_API).replace(/\/+$/, '');
    const url = `${base}/workoutPlans?userId=${encodeURIComponent(env.GYMDOGS_USER_ID)}`;
    const res = await fetch(url, {
      headers: { 'x-functions-key': env.GYMDOGS_API_KEY },
      signal: AbortSignal.timeout(8000),
    });
    // 404 = no plan published. GymDogs treats that as "no session", not an error.
    if (res.status === 404) return chooseWorkout(null, iso, weekPlan);
    if (!res.ok) throw new Error(`GymDogs: HTTP ${res.status}`);
    return chooseWorkout(pickPlan(await res.json(), dayName), iso, weekPlan);
  });
}
