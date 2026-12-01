// Today's workout from the GymDogs app.
// Set GYMDOGS_WORKOUT_URL to a link that returns JSON like:
//   { "name": "Push day", "minutes": 50,
//     "exercises": [ { "name": "Bench press", "sets": "4 × 8" } ] }
// GYMDOGS_TOKEN is optional and sent as a Bearer token if set.
import { cached } from './cache.js';

export function isConfigured(env = process.env) {
  return Boolean(env.GYMDOGS_WORKOUT_URL);
}

export function normalise(raw) {
  const exercises = Array.isArray(raw?.exercises) ? raw.exercises : [];
  return {
    name: String(raw?.name ?? 'Workout'),
    minutes: Number.isFinite(Number(raw?.minutes)) ? Number(raw.minutes) : null,
    exercises: exercises.slice(0, 8).map((e) => ({
      name: String(e?.name ?? ''),
      sets: String(e?.sets ?? ''),
    })).filter((e) => e.name),
  };
}

export async function getWorkout(env = process.env) {
  const url = env.GYMDOGS_WORKOUT_URL;
  if (!url) return null;
  return cached('workout', 10 * 60_000, async () => {
    const headers = env.GYMDOGS_TOKEN ? { authorization: `Bearer ${env.GYMDOGS_TOKEN}` } : {};
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`GymDogs: HTTP ${res.status}`);
    return normalise(await res.json());
  });
}
