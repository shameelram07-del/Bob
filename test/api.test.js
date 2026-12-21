import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { parseRss } from '../lib/news.js';
import { pickPlan, toWorkout, nzToday } from '../lib/workout.js';
import { handle } from '../lib/api.js';

const RSS = `<?xml version="1.0"?><rss><channel><title>Feed</title>
<item><title><![CDATA[Kiwis &amp; Aussies sign <b>deal</b>]]></title>
<link>https://example.nz/a</link><pubDate>Tue, 01 Dec 2026 06:00:00 +1300</pubDate></item>
<item><title>Second &#8216;story&#8217;</title><link>https://example.nz/b</link></item>
<item><title></title></item>
</channel></rss>`;

test('parseRss reads titles, decodes entities, skips empty items', () => {
  const items = parseRss(RSS, 'RNZ');
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'Kiwis & Aussies sign deal');
  assert.equal(items[0].published, '2026-11-30T17:00:00.000Z');
  assert.equal(items[1].title, 'Second ‘story’');
  assert.equal(items[1].published, null);
});

test('parseRss keeps a short summary for reading aloud', () => {
  const long = 'word '.repeat(120);
  const xml = `<rss><channel><item><title>T</title><description><![CDATA[<p>Short &amp; sweet</p>]]></description></item>
<item><title>U</title><description>${long}</description></item></channel></rss>`;
  const [a, b] = parseRss(xml, 'RNZ');
  assert.equal(a.summary, 'Short & sweet');
  assert.ok(b.summary.length <= 321 && b.summary.endsWith('…'));
});

test('nzToday uses Auckland time, not UTC', () => {
  // 11pm UTC on 30 Nov is already 1 Dec (Tuesday) in Auckland.
  assert.deepEqual(nzToday(new Date('2026-11-30T23:00:00Z')), { iso: '2026-12-01', dayName: 'tuesday' });
});

test('pickPlan follows the GymDogs rule', () => {
  const s = { exercises: [] };
  assert.equal(pickPlan([{ schedule: { monday: s } }], 'monday'), s);
  assert.equal(pickPlan({ sessions: [s] }, 'monday'), s);
  assert.equal(pickPlan(s, 'monday'), s);
  assert.equal(pickPlan({ name: 'no exercises' }, 'monday'), null);
  assert.equal(pickPlan(null, 'monday'), null);
});

test('toWorkout shows today\'s session and treats other days as rest', () => {
  const session = { name: 'Push day', duration: 50, focus: 'Chest', date: '2026-12-01',
    exercises: [{ name: 'Bench press', sets: 4, reps: 8 }, { name: 'Plank', sets: 3 }, { reps: 9 }] };
  assert.deepEqual(toWorkout(session, '2026-12-01'), {
    name: 'Push day', minutes: 50, focus: 'Chest', restDay: false,
    exercises: [{ name: 'Bench press', sets: '4 × 8' }, { name: 'Plank', sets: '3' }],
  });
  assert.equal(toWorkout(session, '2026-12-02').restDay, true);
  assert.equal(toWorkout(null, '2026-12-01').name, 'Rest day');
});

test('workout calls the GymDogs API with the key and handles 404 as rest day', async () => {
  const env = { GYMDOGS_API_KEY: 'k1', GYMDOGS_USER_ID: 'user 1', GYMDOGS_API: 'https://gd.test/api/' };
  const seen = [];
  const f = mock.method(globalThis, 'fetch', async (url, opts) => {
    seen.push([url, opts.headers['x-functions-key']]);
    return new Response('', { status: 404 });
  });
  const { body } = await handle('workout', env);
  f.mock.restore();
  assert.deepEqual(seen, [['https://gd.test/api/workoutPlans?userId=user%201', 'k1']]);
  assert.equal(body.live, true);
  assert.equal(body.data.restDay, true);
});

test('oura and workout report not live when not configured', async () => {
  const { fetchedAt, ...notSet } = (await handle('oura', {})).body;
  assert.deepEqual(notSet, { live: false, reason: 'OURA_TOKEN not set' });
  assert.ok(Date.parse(fetchedAt));
  assert.equal((await handle('workout', {})).body.live, false);
  assert.equal((await handle('nope', {})).status, 404);
});

test('oura combines readiness, sleep score and the main sleep session', async () => {
  const data = {
    daily_readiness: [{ day: '2026-11-30', score: 70 }, { day: '2026-12-01', score: 84 }],
    daily_sleep: [{ day: '2026-12-01', score: 78 }],
    sleep: [
      { day: '2026-12-01', total_sleep_duration: 1800, lowest_heart_rate: 60 },
      { day: '2026-12-01', total_sleep_duration: 25920, lowest_heart_rate: 54 },
    ],
  };
  const f = mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.headers.authorization, 'Bearer abc');
    const key = new URL(url).pathname.split('/').pop();
    return new Response(JSON.stringify({ data: data[key] }));
  });
  const { fetchedAt, ...body } = (await handle('oura', { OURA_TOKEN: 'abc' })).body;
  f.mock.restore();
  assert.deepEqual(body, { live: true, data: { readiness: 84, sleep: 78, asleep: '7h 12m', restingHr: 54, day: '2026-12-01' } });
});
