import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { parseRss } from '../lib/news.js';
import { normalise } from '../lib/workout.js';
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

test('workout normalise keeps only safe fields', () => {
  const w = normalise({ name: 'Legs', minutes: '45', exercises: [{ name: 'Squat', sets: '5 × 5', x: 1 }, { sets: '3' }] });
  assert.deepEqual(w, { name: 'Legs', minutes: 45, exercises: [{ name: 'Squat', sets: '5 × 5' }] });
});

test('oura and workout report not live when not configured', async () => {
  assert.deepEqual((await handle('oura', {})).body, { live: false, reason: 'OURA_TOKEN not set' });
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
  const { body } = await handle('oura', { OURA_TOKEN: 'abc' });
  f.mock.restore();
  assert.deepEqual(body, { live: true, data: { readiness: 84, sleep: 78, asleep: '7h 12m', restingHr: 54, day: '2026-12-01' } });
});
