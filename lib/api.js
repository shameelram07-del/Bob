// Answers /api/* requests for the home server (server.js).
import { getNews } from './news.js';
import { getOura } from './oura.js';
import { getWorkout } from './workout.js';

const HANDLERS = {
  // Where the "Ask Vision" brain lives (an Azure Function). Not secret.
  config: async (env) => ({ askUrl: env.VISION_ASK_URL || null }),
  news: async () => ({ live: true, ...(await getNews()) }),
  oura: async (env) => {
    const data = await getOura(env);
    return data ? { live: true, data } : { live: false, reason: 'OURA_TOKEN not set' };
  },
  workout: async (env) => {
    const data = await getWorkout(env);
    return data ? { live: true, data } : { live: false, reason: 'GYMDOGS_API_KEY / GYMDOGS_USER_ID not set' };
  },
};

export const ROUTES = Object.keys(HANDLERS);

// Returns { status, body } so each host can send it its own way.
export async function handle(name, env = process.env) {
  const fn = HANDLERS[name];
  if (!fn) return { status: 404, body: { error: 'Not found' } };
  try {
    // fetchedAt lets the screen say how fresh the data is.
    return { status: 200, body: { ...(await fn(env)), fetchedAt: new Date().toISOString() } };
  } catch (err) {
    console.error(`/api/${name}:`, err);
    return { status: 502, body: { live: false, error: String(err?.message ?? err) } };
  }
}
