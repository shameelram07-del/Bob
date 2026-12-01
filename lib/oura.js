// Oura sleep and readiness via the Oura API v2.
// Needs OURA_TOKEN (an Oura access token, see lib/oura-auth.js).
import { cached } from './cache.js';

const BASE = 'https://api.ouraring.com/v2/usercollection';

function nzDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(d); // YYYY-MM-DD
}

async function get(path, token) {
  // Ask for the last 2 days so "today" still shows something early in the morning.
  const url = `${BASE}/${path}?start_date=${nzDate(-1)}&end_date=${nzDate(1)}`;
  const res = await fetch(url, {
    headers: { authorization: `Bearer ${token}`, 'user-agent': 'Vision/1.0' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Oura ${path}: HTTP ${res.status}`);
  const { data = [] } = await res.json();
  return data;
}

const latest = (rows) => rows.slice().sort((a, b) => (b.day ?? '').localeCompare(a.day ?? ''))[0];

function hoursMinutes(seconds) {
  if (!Number.isFinite(seconds)) return null;
  const mins = Math.round(seconds / 60);
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
}

export function isConfigured(env = process.env) {
  return Boolean(env.OURA_TOKEN);
}

export async function getOura(env = process.env) {
  const token = env.OURA_TOKEN;
  if (!token) return null;
  return cached('oura', 15 * 60_000, async () => {
    const [readiness, sleepScore] = await Promise.all([
      get('daily_readiness', token),
      get('daily_sleep', token),
    ]);
    // Sleep sessions (hours asleep, resting HR) are a nice extra; don't fail without them.
    const sleeps = await get('sleep', token).catch((err) => {
      console.warn(err.message);
      return [];
    });
    // Longest sleep session of the latest night (ignores naps).
    const night = latest(sleeps);
    const mainSleep = sleeps
      .filter((s) => s.day === night?.day)
      .sort((a, b) => (b.total_sleep_duration ?? 0) - (a.total_sleep_duration ?? 0))[0];
    return {
      readiness: latest(readiness)?.score ?? null,
      sleep: latest(sleepScore)?.score ?? null,
      asleep: hoursMinutes(mainSleep?.total_sleep_duration),
      restingHr: mainSleep?.lowest_heart_rate ?? null,
      day: latest(readiness)?.day ?? night?.day ?? null,
    };
  });
}
