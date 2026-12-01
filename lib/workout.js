// Today's workout from the GymDogs API (Azure Functions → Cosmos DB).
// Reads the same endpoint the GymDogs app uses:
//   GET {GYMDOGS_API}/workoutPlans?userId={GYMDOGS_USER_ID}
//   header x-functions-key: {GYMDOGS_API_KEY}
// Settings (environment variables / GitHub secrets):
//   GYMDOGS_API_KEY   the app's NEXT_PUBLIC_PLANS_API_KEY value (required)
//   GYMDOGS_USER_ID   your GymDogs user id (required)
//   GYMDOGS_API       optional, defaults to the live API below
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

export async function getWorkout(env = process.env, now = new Date()) {
  if (!isConfigured(env)) return null;
  const { iso, dayName } = nzToday(now);
  return cached(`workout:${iso}`, 10 * 60_000, async () => {
    const base = (env.GYMDOGS_API || DEFAULT_API).replace(/\/+$/, '');
    const url = `${base}/workoutPlans?userId=${encodeURIComponent(env.GYMDOGS_USER_ID)}`;
    const res = await fetch(url, {
      headers: { 'x-functions-key': env.GYMDOGS_API_KEY },
      signal: AbortSignal.timeout(8000),
    });
    // 404 = no plan published. GymDogs treats that as "no session", not an error.
    if (res.status === 404) return toWorkout(null, iso);
    if (!res.ok) throw new Error(`GymDogs: HTTP ${res.status}`);
    return toWorkout(pickPlan(await res.json(), dayName), iso);
  });
}
