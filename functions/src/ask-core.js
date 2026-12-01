// Vision's brain: takes a question (plus what's on the screen) and asks Claude.
// Kept free of Azure so it can be tested on its own; src/functions/ask.js
// wires it to an Azure Function.
//
// Settings (Azure Function App → Environment variables):
//   ANTHROPIC_API_KEY   the Claude key (never sent to the browser)
//   VISION_PASSCODE     a passcode the Vision page must send; stops strangers using your credit
//   ALLOWED_ORIGINS     comma-separated sites allowed to call this (default: the GitHub Pages site)
//   MAX_PER_DAY         soft daily limit per server instance (default 150)
import { createHash, timingSafeEqual } from 'node:crypto';

export const QUICK_MODEL = 'claude-haiku-5-5';
export const SMART_MODEL = 'claude-sonnet-5-5';
const DEFAULT_ORIGINS = ['https://shameelram07-del.github.io'];
const MAX_QUESTION = 500;

export const SYSTEM_PROMPT = `You are Vision, Shameel's personal home assistant in Auckland, New Zealand.
Your answers are read aloud by a speaker, so:
- Reply in plain spoken English: no markdown, lists, emoji, or URLs.
- Keep it short: one to three sentences unless asked for more.
- Use New Zealand English and metric units, and Auckland time.
Use the "What's on the screen" details when they're relevant (weather, news, today's workout).
If something isn't in those details and you don't know it, say so briefly rather than guessing.
You can't control lights, plugs, the TV or cameras yet; if asked, say that's coming once Home Assistant is set up.`;

/** Bigger or "thinking" questions go to the smarter model; quick ones to the fast one. */
export function pickModel(question) {
  const q = question.toLowerCase();
  const thinky = /\b(why|should|plan|explain|summari[sz]e|advice|advise|compare|recommend|help me|what do you think|how do i|how can i|tell me about)\b/;
  const words = q.split(/\s+/).filter(Boolean).length;
  return thinky.test(q) || words > 14 ? SMART_MODEL : QUICK_MODEL;
}

/** Turns the screen's data into a short text block for Claude. Oura is left out on purpose. */
export function contextText(ctx = {}, now = new Date()) {
  const lines = [];
  const time = new Intl.DateTimeFormat('en-NZ', {
    timeZone: 'Pacific/Auckland', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit',
  }).format(now);
  lines.push(`Now: ${time}`);
  const w = ctx.weather;
  if (w && Number.isFinite(Number(w.temp))) {
    lines.push(`Weather: ${Number(w.temp)}°C, ${clip(w.desc, 40)}, chance of rain today ${Number(w.rain) || 0}%`);
  }
  const wo = ctx.workout;
  if (wo && typeof wo === 'object') {
    if (wo.restDay || !Array.isArray(wo.exercises) || !wo.exercises.length) lines.push('Workout today: rest day');
    else {
      const ex = wo.exercises.slice(0, 8).map((e) => `${clip(e?.name, 40)} ${clip(e?.sets, 20)}`.trim()).join('; ');
      lines.push(`Workout today: ${clip(wo.name, 40)} (${ex})`);
    }
  }
  if (Array.isArray(ctx.news) && ctx.news.length) {
    lines.push('Top news headlines:');
    for (const n of ctx.news.slice(0, 6)) lines.push(`- ${clip(n?.source, 20)}: ${clip(n?.title, 200)}`);
  }
  return lines.join('\n');
}

function clip(v, max) {
  return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function sameSecret(a, b) {
  const h = (s) => createHash('sha256').update(String(s ?? '')).digest();
  return timingSafeEqual(h(a), h(b));
}

// Soft per-instance daily counter. The real hard limit is your prepaid Claude credit.
const usage = { day: '', count: 0 };
function overDailyLimit(max, now) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(now);
  if (usage.day !== day) { usage.day = day; usage.count = 0; }
  usage.count += 1;
  return usage.count > max;
}
export function _resetUsage() { usage.day = ''; usage.count = 0; }

function corsHeaders(origin, env) {
  const allowed = (env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',') : DEFAULT_ORIGINS).map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, x-vision-passcode',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

/**
 * Handles one request. `claude` is an Anthropic client (injected so tests can fake it).
 * Returns { status, headers, body } where body is a plain object.
 */
export async function handleAsk({ method, origin, passcode, body, env, claude, now = new Date(), log = console }) {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', ...corsHeaders(origin, env) };
  const reply = (status, obj) => ({ status, headers, body: obj });

  if (method === 'OPTIONS') return { status: 204, headers, body: null };
  if (method !== 'POST') return reply(405, { error: 'Use POST' });
  if (!headers['access-control-allow-origin']) return reply(403, { error: 'This site is not allowed to ask Vision.' });
  if (!env.ANTHROPIC_API_KEY || !env.VISION_PASSCODE) return reply(503, { error: 'Vision is not set up yet.' });
  if (!sameSecret(passcode, env.VISION_PASSCODE)) return reply(401, { error: 'Wrong passcode.' });

  const question = clip(body?.question, MAX_QUESTION);
  if (!question) return reply(400, { error: 'Ask me something.' });
  if (overDailyLimit(Number(env.MAX_PER_DAY) || 150, now)) {
    return reply(429, { error: 'That’s enough questions for today. I’ll be back tomorrow.' });
  }

  const model = pickModel(question);
  const params = {
    model,
    max_tokens: 4000,
    output_config: { effort: 'low' },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: `What's on the screen:\n${contextText(body?.context, now)}\n\nQuestion: ${question}` }],
  };

  let response;
  try {
    response = model === SMART_MODEL
      // On a safety decline, let the API retry on a suitable model automatically.
      ? await claude.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
      : await claude.messages.create(params);
  } catch (err) {
    log.error?.(`Claude error: ${err?.status ?? ''} ${err?.message ?? err}`);
    if (err?.status === 429) return reply(503, { error: 'Vision is busy. Try again in a minute.' });
    if (err?.status === 400 && /credit|balance/i.test(String(err?.message))) {
      return reply(402, { error: 'Vision is out of credit. Top up at console.anthropic.com.' });
    }
    return reply(502, { error: 'Vision couldn’t reach its brain just now.' });
  }

  if (response.stop_reason === 'refusal') {
    return reply(200, { answer: 'Sorry, I can’t help with that one.', model: response.model });
  }
  const answer = response.content.filter((b) => b.type === 'text').map((b) => b.text).join(' ').trim();
  return reply(200, { answer: answer || 'Sorry, I didn’t catch that.', model: response.model });
}
