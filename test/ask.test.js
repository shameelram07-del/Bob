import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { handleAsk, pickModel, contextText, _resetUsage, QUICK_MODEL, SMART_MODEL } from '../functions/src/ask-core.js';

const ORIGIN = 'https://shameelram07-del.github.io';
const env = { ANTHROPIC_API_KEY: 'k', VISION_PASSCODE: 'open sesame', MAX_PER_DAY: '3' };
const NOW = new Date('2026-12-02T19:30:00Z'); // 8:30am Thu 3 Dec in Auckland

function fakeClaude(reply = { stop_reason: 'end_turn', model: 'm', content: [{ type: 'text', text: 'Hi there.' }] }) {
  const calls = [];
  const create = async (params) => { calls.push(params); if (reply instanceof Error) throw reply; return reply; };
  return { calls, messages: { create }, beta: { messages: { create } } };
}

const ask = (over = {}) => handleAsk({
  method: 'POST', origin: ORIGIN, passcode: 'open sesame',
  body: { question: 'What is the weather?' }, env, claude: fakeClaude(), now: NOW, log: { error() {} }, ...over,
});

beforeEach(() => _resetUsage());

test('answers with the quick model and allows the Vision site', async () => {
  const claude = fakeClaude();
  const r = await ask({ claude });
  assert.equal(r.status, 200);
  assert.equal(r.body.answer, 'Hi there.');
  assert.equal(r.headers['access-control-allow-origin'], ORIGIN);
  assert.equal(claude.calls[0].model, QUICK_MODEL);
  assert.equal(claude.calls[0].output_config.effort, 'low');
  assert.equal(claude.calls[0].betas, undefined);
});

test('bigger questions go to the smart model with refusal fallback on', async () => {
  const claude = fakeClaude();
  await ask({ claude, body: { question: 'Should I train hard today given the weather?' } });
  assert.equal(claude.calls[0].model, SMART_MODEL);
  assert.deepEqual(claude.calls[0].betas, ['server-side-fallback-2026-07-01']);
  assert.equal(claude.calls[0].fallbacks, 'default');
});

test('pickModel keeps short commands on the quick model', () => {
  assert.equal(pickModel("what's my workout"), QUICK_MODEL);
  assert.equal(pickModel('Explain the news today'), SMART_MODEL);
});

test('wrong passcode, other sites and missing setup are refused without calling Claude', async () => {
  const claude = fakeClaude();
  assert.equal((await ask({ claude, passcode: 'nope' })).status, 401);
  assert.equal((await ask({ claude, passcode: undefined })).status, 401);
  const other = await ask({ claude, origin: 'https://evil.example' });
  assert.equal(other.status, 403);
  assert.equal(other.headers['access-control-allow-origin'], undefined);
  assert.equal((await ask({ claude, env: { VISION_PASSCODE: 'x' } })).status, 503);
  assert.equal((await ask({ claude, body: { question: '   ' } })).status, 400);
  assert.equal(claude.calls.length, 0);
});

test('preflight OPTIONS returns CORS headers and no body', async () => {
  const r = await ask({ method: 'OPTIONS' });
  assert.equal(r.status, 204);
  assert.equal(r.body, null);
  assert.match(r.headers['access-control-allow-headers'], /x-vision-passcode/);
});

test('daily limit kicks in', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await ask()).status, 200);
  assert.equal((await ask()).status, 429);
});

test('friendly errors for refusals, credit and outages', async () => {
  const refused = await ask({ claude: fakeClaude({ stop_reason: 'refusal', model: 'm', content: [] }) });
  assert.match(refused.body.answer, /can’t help/);
  const credit = Object.assign(new Error('Your credit balance is too low'), { status: 400 });
  assert.equal((await ask({ claude: fakeClaude(credit) })).status, 402);
  const down = Object.assign(new Error('overloaded'), { status: 529 });
  assert.equal((await ask({ claude: fakeClaude(down) })).status, 502);
});

test('context includes time, weather, workout and news but never Oura', () => {
  const text = contextText({
    weather: { temp: 19, desc: 'Light rain', rain: 70 },
    workout: { name: 'Push day', exercises: [{ name: 'Bench press', sets: '4 × 8' }] },
    news: [{ source: 'RNZ', title: 'Headline one' }],
    oura: { readiness: 84 },
  }, NOW);
  assert.match(text, /Thursday, 3 December at 8:30 am/);
  assert.match(text, /19°C, Light rain, chance of rain today 70%/);
  assert.match(text, /Push day \(Bench press 4 × 8\)/);
  assert.match(text, /RNZ: Headline one/);
  assert.doesNotMatch(text, /84|readiness/i);
});
