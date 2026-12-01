// Jarvis morning screen — proof of concept.
// Live: clock, date, greeting, Auckland weather (Open-Meteo, free, no key).
// From our server (/api/*): news, Oura, workout. If any of those isn't set up
// yet, or the page is opened without the server, it shows SAMPLE data with a tag.

const TZ = 'Pacific/Auckland';
const NAME = 'Shameel';
const LOCATION = { lat: -36.85, lon: 174.76 }; // Auckland

const SAMPLE = {
  oura: { readiness: 84, sleep: 78, asleep: '7h 12m', restingHr: 54 },
  news: [
    { source: 'RNZ', age: '32 min ago', title: 'Top headline from your news feed shows here' },
    { source: 'NZ Herald', age: '1 hr ago', title: 'Second story, kept short so it reads from across the room' },
    { source: 'Stuff', age: '2 hr ago', title: 'Third story from a source you choose' },
    { source: 'Tech', age: '3 hr ago', title: 'A topic you follow, like AI or smart home' },
  ],
  workout: {
    name: 'Push day',
    minutes: 50,
    exercises: [
      { name: 'Bench press', sets: '4 × 8' },
      { name: 'Overhead press', sets: '3 × 10' },
      { name: 'Incline dumbbell', sets: '3 × 12' },
      { name: 'Tricep dips', sets: '3 × to failure' },
    ],
  },
};

const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) node.append(c);
  return node;
}

/* ---------- Clock, date, greeting ---------- */

function nzParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-NZ', {
    timeZone: TZ, hour: 'numeric', hour12: false,
  }).formatToParts(date);
  return Number(parts.find((p) => p.type === 'hour').value) % 24;
}

function tickClock() {
  const now = new Date();
  $('clock').textContent = new Intl.DateTimeFormat('en-NZ', {
    timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(now).replace(/\s?[ap]m$/i, '');
  $('date').textContent = new Intl.DateTimeFormat('en-NZ', {
    timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long',
  }).format(now);
  const h = nzParts(now);
  const part = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  $('greeting').textContent = `Good ${part}, ${NAME}`;
}

/* ---------- Weather ---------- */

// One or two words, to fit under each time.
const SHORT_CODES = {
  0: 'Clear', 1: 'Clear', 2: 'Some cloud', 3: 'Cloudy', 45: 'Fog', 48: 'Fog',
  51: 'Drizzle', 53: 'Drizzle', 55: 'Drizzle', 56: 'Drizzle', 57: 'Drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Rain', 67: 'Rain',
  71: 'Snow', 73: 'Snow', 75: 'Snow', 77: 'Snow', 80: 'Showers', 81: 'Showers',
  82: 'Heavy rain', 85: 'Snow', 86: 'Snow', 95: 'Storms', 96: 'Storms', 99: 'Storms',
};

const WEATHER_CODES = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy',
  45: 'Foggy', 48: 'Foggy', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 80: 'Showers', 81: 'Showers',
  82: 'Heavy showers', 95: 'Thunderstorms', 96: 'Thunderstorms', 99: 'Thunderstorms',
};

async function loadWeather() {
  const url = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${LOCATION.lat}&longitude=${LOCATION.lon}`
    + '&current=temperature_2m,weather_code'
    + '&hourly=temperature_2m,weather_code'
    + '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max'
    + `&timezone=${encodeURIComponent(TZ)}&forecast_days=2`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    renderWeather(await res.json());
  } catch (err) {
    console.warn('Weather failed', err);
    $('w-desc').textContent = 'Weather unavailable';
  }
}

function renderWeather(data) {
  const { current, daily, hourly } = data;
  $('w-temp').textContent = `${Math.round(current.temperature_2m)}°`;
  $('w-desc').textContent = WEATHER_CODES[current.weather_code] ?? 'Unknown';
  $('w-range').textContent =
    `High ${Math.round(daily.temperature_2m_max[0])}° · Low ${Math.round(daily.temperature_2m_min[0])}°`;

  // Next three 3-hour slots, then rain chance.
  const nowHour = current.time.slice(0, 13); // "YYYY-MM-DDTHH"
  const start = Math.max(0, hourly.time.findIndex((t) => t.startsWith(nowHour)));
  const box = $('w-hours');
  box.replaceChildren();
  for (const offset of [3, 6, 9]) {
    const i = start + offset;
    if (i >= hourly.time.length) break;
    const hour = Number(hourly.time[i].slice(11, 13));
    const label = hour === 0 ? '12am' : hour === 12 ? '12pm' : hour < 12 ? `${hour}am` : `${hour - 12}pm`;
    box.append(el('div', {}, [
      el('span', { text: label }),
      el('span', { text: SHORT_CODES[hourly.weather_code?.[i]] ?? '–' }),
    ]));
  }
  box.append(el('div', {}, [
    el('span', { text: 'Rain' }),
    el('span', { text: `${daily.precipitation_probability_max[0] ?? 0}%`, style: 'color: var(--accent)' }),
  ]));
}

/* ---------- Oura (sample) ---------- */

function ring(target, label, value, colour) {
  const C = 2 * Math.PI * 44;
  const pct = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  const dash = (pct / 100) * C;
  target.innerHTML = `
    <div class="dial">
      <svg viewBox="0 0 104 104" role="img" aria-label="${label} ${value} out of 100">
        <circle cx="52" cy="52" r="44" fill="none" stroke="var(--line)" stroke-width="9"/>
        <circle cx="52" cy="52" r="44" fill="none" stroke="${colour}" stroke-width="9"
          stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${C.toFixed(1)}"
          transform="rotate(-90 52 52)"/>
      </svg>
      <div class="num">${value}</div>
    </div>
    <figcaption>${label}</figcaption>`;
}

function renderOura(o) {
  ring($('ring-readiness'), 'Readiness', o.readiness ?? '–', 'var(--accent)');
  ring($('ring-sleep'), 'Sleep', o.sleep ?? '–', 'var(--warm)');
  $('oura-extra').textContent = [o.asleep && `${o.asleep} asleep`, o.restingHr && `Resting HR ${o.restingHr}`]
    .filter(Boolean).join(' · ') || '\u00a0';
}

/* ---------- News (sample) ---------- */

function timeAgo(iso) {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(mins)) return '';
  if (mins < 60) return `${Math.max(1, mins)} min ago`;
  const hrs = Math.round(mins / 60);
  return hrs < 24 ? `${hrs} hr ago` : `${Math.round(hrs / 24)} d ago`;
}

function renderNews(items) {
  $('news-list').replaceChildren(...items.map((n) => el('article', { class: 'news-item' }, [
    el('div', { class: 'news-src', text: [n.source, n.age ?? (n.published && timeAgo(n.published))].filter(Boolean).join(' · ') }),
    el('div', { class: 'news-title', text: n.title }),
  ])));
}

/* ---------- Workout (sample) ---------- */

function renderWorkout(w) {
  $('wo-name').textContent = w.name;
  $('wo-meta').textContent = w.exercises.length
    ? [`${w.exercises.length} exercise${w.exercises.length === 1 ? '' : 's'}`, w.minutes && `about ${w.minutes} min`, w.focus].filter(Boolean).join(' · ')
    : 'Nothing scheduled today. Recover well.';
  $('wo-list').replaceChildren(...w.exercises.map((e) => el('li', {}, [
    el('b', { text: e.name }),
    el('span', { text: e.sets }),
  ])));
}

/* ---------- Live data from our server, with sample fallback ---------- */

// Home server: /api/<name>. GitHub Pages: data/<name>.json (built by Actions).
async function api(name) {
  for (const url of [`api/${name}`, `data/${name}.json`]) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const body = await res.json();
      return body.live ? body : null;
    } catch {
      // try the next source; if none work, the card shows sample data
    }
  }
  return null;
}

function setLive(tagId, live) {
  $(tagId).hidden = live;
}

async function loadNews() {
  const r = await api('news');
  renderNews(r?.items?.length ? r.items : SAMPLE.news);
  setLive('tag-news', Boolean(r?.items?.length));
}

async function loadOura() {
  const r = await api('oura');
  renderOura(r?.data ?? SAMPLE.oura);
  setLive('tag-oura', Boolean(r?.data));
}

async function loadWorkout() {
  const r = await api('workout');
  renderWorkout(r?.data ?? SAMPLE.workout);
  setLive('tag-workout', Boolean(r?.data));
}

/* ---------- Start ---------- */

function every(fn, ms) { fn(); setInterval(fn, ms); }

every(tickClock, 10_000);
every(loadWeather, 15 * 60_000);
every(loadNews, 10 * 60_000);
every(loadOura, 15 * 60_000);
every(loadWorkout, 15 * 60_000);
