// Vision morning screen.
// Live in the browser: clock, date, greeting, Auckland weather (Open-Meteo).
// From our data (/api/* on the home server, data/*.json on GitHub Pages):
// news, Oura, workout. Anything not set up yet shows SAMPLE data with a tag.

const TZ = 'Pacific/Auckland';
const LOCATION = { lat: -36.85, lon: 174.76 }; // Auckland
const NEWS_CYCLE_MS = 9000;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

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

// What the one-line summary is built from (live data only).
const state = { weather: null, oura: null, workout: null, news: null };

const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) if (c != null) node.append(c);
  return node;
}

/* ---------- Motion helpers ---------- */

// Cards fade up out of a blur as they scroll into view.
const revealer = 'IntersectionObserver' in window && !REDUCED
  ? new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in');
      e.target.dispatchEvent(new Event('in'));
      revealer.unobserve(e.target);
    }
  }, { threshold: 0.12 })
  : null;

document.querySelectorAll('.reveal').forEach((node) => {
  if (revealer) revealer.observe(node);
  else node.classList.add('in');
});

/** Run fn once the card holding `node` is on screen. */
function whenIn(node, fn) {
  const card = node.closest('.reveal');
  if (!card || card.classList.contains('in')) fn();
  else card.addEventListener('in', fn, { once: true });
}

/** Count a number up (or down) to its new value. */
function countTo(node, to) {
  if (!Number.isFinite(to)) { node.textContent = '–'; delete node.dataset.v; return; }
  const from = Number(node.dataset.v ?? 0);
  node.dataset.v = to;
  if (REDUCED || from === to) { node.textContent = to; return; }
  whenIn(node, () => {
    const start = performance.now();
    const dur = 1400;
    const step = (now) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - (1 - t) ** 3;
      node.textContent = Math.round(from + (to - from) * eased);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/** Swap text with a small rise-and-unblur, only when it actually changes. */
function setTicking(node, text) {
  if (node.textContent === text) return;
  node.replaceChildren(el('span', { class: REDUCED ? '' : 'tick', text }));
}

/* ---------- Clock, date, greeting, time-of-day colour ---------- */

function nzHour(now) {
  const h = new Intl.DateTimeFormat('en-NZ', { timeZone: TZ, hour: 'numeric', hour12: false })
    .formatToParts(now).find((p) => p.type === 'hour').value;
  return Number(h) % 24;
}

function timeOfDay(h) {
  if (h >= 5 && h < 11) return 'dawn';
  if (h >= 11 && h < 17) return 'day';
  if (h >= 17 && h < 21) return 'dusk';
  return 'night';
}

function tickClock() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-NZ', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true })
    .formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t)?.value ?? '';
  setTicking($('clock-hm'), `${get('hour')}:${get('minute')}`);
  $('clock-ap').textContent = get('dayPeriod').toLowerCase().replace(/\./g, '');
  $('date').textContent = new Intl.DateTimeFormat('en-NZ', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(now);

  const h = nzHour(now);
  const greet = h < 4 ? 'Still up,' : h < 12 ? 'Good morning,' : h < 17 ? 'Good afternoon,' : 'Good evening,';
  if ($('greet-part').textContent !== greet) $('greet-part').textContent = greet;
  const tod = timeOfDay(h);
  if (document.documentElement.dataset.tod !== tod) {
    document.documentElement.dataset.tod = tod;
    // Match the phone's status bar to the background.
    document.querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  }
}

/* ---------- Summary line ---------- */

function renderSummary() {
  const bits = [];
  const w = state.weather;
  if (w) {
    bits.push(el('b', { text: `${w.temp}°` }), ` and ${w.desc.toLowerCase()}`);
    bits.push(w.rain >= 60 ? '. Bring a jacket. ' : '. ');
  }
  const o = state.oura;
  if (o && Number.isFinite(o.readiness)) {
    const mood = o.readiness >= 85 ? 'you’re primed' : o.readiness >= 70 ? 'good to go' : 'take it easy';
    bits.push('Readiness ', el('b', { text: String(o.readiness) }), `, ${mood}. `);
  }
  const wo = state.workout;
  if (wo) {
    if (wo.restDay || !wo.exercises?.length) bits.push('Rest day today.');
    else bits.push(el('b', { text: wo.name }), ' on the board.');
  }
  $('summary').replaceChildren(...(bits.length ? bits : ['Here’s your day.']));
}

/* ---------- Weather ---------- */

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
  56: 'Freezing drizzle', 57: 'Freezing drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow', 80: 'Showers', 81: 'Showers',
  82: 'Heavy showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorms', 96: 'Thunderstorms', 99: 'Thunderstorms',
};

function iconKind(code, night) {
  if (code <= 1) return night ? 'moon' : 'sun';
  if (code === 2) return night ? 'moon-cloud' : 'sun-cloud';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'rain';
}

const CLOUD = '<path class="cloud" d="M30 70h44a13 13 0 0 0 1-26 19 19 0 0 0-36-6 15 15 0 0 0-9 32z"/>';
const SUN = (() => {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    const p = (r) => [50 + r * Math.cos(a), 50 + r * Math.sin(a)].map((n) => n.toFixed(1));
    const [x1, y1] = p(27); const [x2, y2] = p(37);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join('');
  return `<g class="sunrays">${rays}</g><circle class="sun-core" cx="50" cy="50" r="17"/>`;
})();
const MOON = '<path class="moon" d="M58 22a30 30 0 1 0 22 44A25 25 0 0 1 58 22z"/>';

function weatherIcon(kind) {
  const up = (inner) => `<g transform="translate(0 -10)">${inner}</g>`;
  const body = {
    sun: SUN,
    moon: MOON,
    'sun-cloud': `<g transform="translate(-2 -6) scale(.78)">${SUN}</g><g transform="translate(6 8)">${CLOUD}</g>`,
    'moon-cloud': `<g transform="translate(-4 -8) scale(.7)">${MOON}</g><g transform="translate(6 8)">${CLOUD}</g>`,
    cloud: `<g transform="translate(0 2)">${CLOUD}</g>`,
    rain: `${up(CLOUD)}<line class="drop" x1="40" y1="72" x2="37" y2="80"/><line class="drop" x1="54" y1="72" x2="51" y2="80"/><line class="drop" x1="68" y1="72" x2="65" y2="80"/>`,
    snow: `${up(CLOUD)}<circle class="flake" cx="40" cy="76" r="3"/><circle class="flake" cx="54" cy="76" r="3"/><circle class="flake" cx="68" cy="76" r="3"/>`,
    storm: `${up(CLOUD)}<path class="bolt" d="M54 62 42 80h10l-4 14 14-20H52l4-12z"/>`,
    fog: `${up(CLOUD)}<line class="fogline" x1="28" y1="74" x2="72" y2="74"/><line class="fogline" x1="34" y1="84" x2="78" y2="84"/>`,
  }[kind] ?? SUN;
  return `<svg class="wx" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

async function loadWeather() {
  const url = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${LOCATION.lat}&longitude=${LOCATION.lon}`
    + '&current=temperature_2m,weather_code,is_day'
    + '&hourly=temperature_2m,weather_code,is_day'
    + '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max'
    + `&timezone=${encodeURIComponent(TZ)}&forecast_days=2`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    renderWeather(await res.json());
  } catch (err) {
    console.warn('Weather failed', err);
    if (!state.weather) $('w-desc').textContent = 'Weather unavailable';
  }
}

function isNight(isDay, hourStr) {
  if (isDay === 0 || isDay === 1) return isDay === 0;
  const h = Number(String(hourStr).slice(11, 13));
  return h >= 20 || h < 6;
}

function renderWeather(data) {
  const { current, daily, hourly } = data;
  const temp = Math.round(current.temperature_2m);
  const desc = WEATHER_CODES[current.weather_code] ?? 'Unknown';
  const rain = daily.precipitation_probability_max?.[0] ?? 0;
  const kind = iconKind(current.weather_code, isNight(current.is_day, current.time));

  if ($('w-icon').dataset.kind !== kind) {
    $('w-icon').innerHTML = weatherIcon(kind);
    $('w-icon').dataset.kind = kind;
  }
  countTo($('w-temp'), temp);
  $('w-desc').textContent = desc;
  $('w-range').textContent = `High ${Math.round(daily.temperature_2m_max[0])}° · Low ${Math.round(daily.temperature_2m_min[0])}°`;

  // Next three 3-hour slots, then rain chance.
  const nowHour = current.time.slice(0, 13); // "YYYY-MM-DDTHH"
  const start = Math.max(0, hourly.time.findIndex((t) => t.startsWith(nowHour)));
  const slots = [];
  for (const offset of [3, 6, 9]) {
    const i = start + offset;
    if (i >= hourly.time.length) break;
    const hour = Number(hourly.time[i].slice(11, 13));
    const label = hour === 0 ? '12am' : hour === 12 ? '12pm' : hour < 12 ? `${hour}am` : `${hour - 12}pm`;
    const code = hourly.weather_code?.[i];
    const icon = el('span', { 'aria-hidden': 'true' });
    icon.innerHTML = weatherIcon(iconKind(code, isNight(hourly.is_day?.[i], hourly.time[i])));
    slots.push(el('div', { class: 'hour' }, [
      el('span', { class: 't', text: label }), icon,
      el('span', { class: 'c', text: SHORT_CODES[code] ?? '–' }),
    ]));
  }
  const rainNum = el('span');
  slots.push(el('div', { class: 'hour' }, [
    el('span', { class: 't', text: 'Rain' }),
    el('span', { class: 'c acc' }, [rainNum, '%']),
  ]));
  $('w-hours').replaceChildren(...slots);
  rainNum.dataset.v = $('w-hours').dataset.rain ?? 0;
  $('w-hours').dataset.rain = rain;
  countTo(rainNum, rain);
  whenIn($('w-rainbar'), () => { $('w-rainbar').style.width = `${Math.max(0, Math.min(100, rain))}%`; });

  state.weather = { temp, desc, rain };
  renderSummary();
}

/* ---------- Oura ---------- */

function ensureRing(target, label, colourVar) {
  if (target.dataset.ready) return;
  const C = 2 * Math.PI * 44;
  target.innerHTML = `
    <div class="dial">
      <svg viewBox="0 0 104 104" role="img" aria-label="${label}">
        <circle cx="52" cy="52" r="44" fill="none" stroke="var(--track)" stroke-width="8"/>
        <circle class="arc" cx="52" cy="52" r="44" fill="none" stroke="var(${colourVar})" stroke-width="8"
          stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}"
          style="--C:${C.toFixed(1)}; --off:${C.toFixed(1)}; --ring-glow: rgba(var(${colourVar}-rgb), .35)"/>
      </svg>
      <div class="num">–</div>
    </div>
    <figcaption>${label}</figcaption>`;
  target.dataset.ready = '1';
  target.dataset.c = C;
}

function setRing(target, label, value) {
  const C = Number(target.dataset.c);
  const pct = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  const arc = target.querySelector('.arc');
  // Two frames so a brand-new ring animates from empty.
  requestAnimationFrame(() => requestAnimationFrame(() => arc.style.setProperty('--off', (C * (1 - pct / 100)).toFixed(1))));
  target.querySelector('svg').setAttribute('aria-label', `${label} ${Number.isFinite(value) ? value : 'unknown'} out of 100`);
  countTo(target.querySelector('.num'), value);
}

/** Oura's "day" is the day you woke up. Today → "Last night", otherwise the date. */
function nightLabel(day) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  if (day === today) return 'Last night';
  const d = new Date(`${day}T12:00:00Z`);
  return new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(d);
}

/* How old the fetched data is, shown in the footer. */
const fetched = {};
function noteFetched(name, iso) {
  if (iso) fetched[name] = iso; else delete fetched[name];
  renderFreshness();
}
function renderFreshness() {
  const times = Object.values(fetched).map((t) => Date.parse(t)).filter(Number.isFinite);
  if (!times.length) return;
  const mins = Math.round((Date.now() - Math.min(...times)) / 60_000);
  const age = mins < 2 ? 'just now' : mins < 60 ? `${mins} min ago` : `${Math.round(mins / 60)} hr ago`;
  $('status-text').textContent = `Data updated ${age} · Home controls arrive with Home Assistant`;
  document.querySelector('.status .dot').style.background = mins > 45 ? 'var(--acc)' : 'var(--ok, #6E9F6B)';
}
setInterval(renderFreshness, 60_000);

function renderOura(o) {
  ensureRing($('ring-readiness'), 'Readiness', '--acc');
  ensureRing($('ring-sleep'), 'Sleep', '--acc2');
  setRing($('ring-readiness'), 'Readiness', o.readiness);
  setRing($('ring-sleep'), 'Sleep', o.sleep);
  // Say which night the scores are for, so stale data is obvious.
  $('oura-day').textContent = o.day ? nightLabel(o.day) : 'Last night';
  $('oura-extra').textContent = [o.asleep && `${o.asleep} asleep`, o.restingHr && `Resting HR ${o.restingHr}`]
    .filter(Boolean).join(' · ') || ' ';
}

/* ---------- News: highlight one story at a time ---------- */

let newsIdx = 0;
let newsTimer = null;

function timeAgo(iso) {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(mins)) return '';
  if (mins < 60) return `${Math.max(1, mins)} min ago`;
  const hrs = Math.round(mins / 60);
  return hrs < 24 ? `${hrs} hr ago` : `${Math.round(hrs / 24)} d ago`;
}

function showStory(i) {
  const items = [...$('news-list').children];
  if (!items.length) return;
  newsIdx = i % items.length;
  items.forEach((n, j) => n.classList.toggle('on', j === newsIdx));
}

/* Read aloud with the device's own voice (free, works offline on iPhone/Android). */

const CAN_SPEAK = 'speechSynthesis' in window;
let speakingBtn = null;
let newsItems = [];

function pickVoice() {
  const voices = speechSynthesis.getVoices();
  for (const lang of ['en-NZ', 'en-AU', 'en-GB', 'en-US']) {
    const v = voices.find((x) => x.lang === lang || x.lang?.replace('_', '-') === lang);
    if (v) return v;
  }
  return voices.find((x) => x.lang?.startsWith('en')) ?? null;
}

function storyText(n) {
  return [n.title, n.summary && n.summary !== n.title ? n.summary : ''].filter(Boolean).join('. ');
}

function stopSpeaking() {
  if (!CAN_SPEAK) return;
  speechSynthesis.cancel();
  if (speakingBtn) speakingBtn.setAttribute('aria-pressed', 'false');
  speakingBtn = null;
  startNewsCycle();
}

/** Speak a list of texts in order; onEach(i) fires as each one starts. */
function speak(texts, btn, onEach) {
  if (!CAN_SPEAK) return;
  const wasThis = speakingBtn === btn;
  stopSpeaking();
  if (wasThis) return; // second tap = stop
  speakingBtn = btn;
  btn.setAttribute('aria-pressed', 'true');
  clearInterval(newsTimer); // hold the highlight on what's being read
  const voice = pickVoice();
  texts.forEach((text, i) => {
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.rate = 0.98;
    u.onstart = () => onEach?.(i);
    if (i === texts.length - 1) u.onend = () => { if (speakingBtn === btn) stopSpeaking(); };
    speechSynthesis.speak(u);
  });
}

function safeLink(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

const SPEAKER_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>';

function startNewsCycle() {
  clearInterval(newsTimer);
  if (!REDUCED && newsItems.length > 1) newsTimer = setInterval(() => showStory(newsIdx + 1), NEWS_CYCLE_MS);
}

function renderNews(items) {
  if (speakingBtn) stopSpeaking();
  newsItems = items;
  const list = $('news-list');
  list.style.setProperty('--cycle', `${NEWS_CYCLE_MS}ms`);
  list.replaceChildren(...items.map((n, i) => {
    const href = safeLink(n.link);
    const head = [
      el('div', { class: 'news-src', text: [n.source, n.age ?? (n.published && timeAgo(n.published))].filter(Boolean).join(' · ') }),
      el('div', { class: 'news-title', text: n.title }),
    ];
    const body = href
      ? el('a', { class: 'news-link', href, target: '_blank', rel: 'noopener noreferrer' }, head)
      : el('div', { class: 'news-link' }, head);
    const kids = [body];
    if (CAN_SPEAK) {
      const btn = el('button', { type: 'button', class: 'listen', 'aria-pressed': 'false', 'aria-label': `Listen: ${n.title}` });
      btn.innerHTML = SPEAKER_SVG;
      btn.addEventListener('click', () => speak([storyText(n)], btn, () => showStory(i)));
      kids.push(btn);
    }
    kids.push(el('span', { class: 'bar', 'aria-hidden': 'true' }));
    return el('article', { class: 'news-item' }, kids);
  }));
  whenIn(list, () => { showStory(0); startNewsCycle(); });
}

if (CAN_SPEAK) {
  speechSynthesis.getVoices(); // some browsers load voices lazily
  $('read-all').addEventListener('click', (e) => {
    const intro = `Here's the news. `;
    speak(newsItems.map((n, i) => (i === 0 ? intro : '') + storyText(n)), e.currentTarget, (i) => showStory(i));
  });
} else {
  $('read-all').hidden = true;
}

/* ---------- Workout ---------- */

function renderWorkout(w) {
  $('wo-name').textContent = w.name;
  $('wo-meta').textContent = w.exercises.length
    ? [`${w.exercises.length} exercise${w.exercises.length === 1 ? '' : 's'}`, w.minutes && `about ${w.minutes} min`, w.focus].filter(Boolean).join(' · ')
    : 'Nothing scheduled today. Recover well.';
  $('wo-list').replaceChildren(...w.exercises.map((e, i) => el('li', { style: `--i:${i}` }, [
    el('b', { text: e.name }),
    el('span', { text: e.sets }),
  ])));
}

/* ---------- Live data, with sample fallback ---------- */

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
  state.news = r?.items?.length ? r.items : null;
  noteFetched('news', r?.fetchedAt);
}

async function loadOura() {
  const r = await api('oura');
  renderOura(r?.data ?? SAMPLE.oura);
  setLive('tag-oura', Boolean(r?.data));
  state.oura = r?.data ?? null;
  noteFetched('oura', r?.fetchedAt);
  renderSummary();
}

async function loadWorkout() {
  const r = await api('workout');
  renderWorkout(r?.data ?? SAMPLE.workout);
  setLive('tag-workout', Boolean(r?.data));
  state.workout = r?.data ?? null;
  noteFetched('workout', r?.fetchedAt);
  renderSummary();
}

/* ---------- Ask Vision: talk or type, Claude answers, Vision speaks ---------- */

const ask = {
  dialog: $('ask'), answer: $('ask-answer'), form: $('ask-form'), input: $('ask-input'),
  mic: $('ask-mic'), passForm: $('ask-pass'), passInput: $('ask-passcode'),
  url: null, busy: false, recog: null,
};
const PASS_KEY = 'vision-passcode';

function store(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
  } catch { /* private mode etc. */ }
  return null;
}

async function loadAskConfig() {
  for (const url of ['api/config', 'data/config.json']) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) { ask.url = (await res.json()).askUrl || null; return; }
    } catch { /* try next */ }
  }
}

function showAnswer(text, kind = '') {
  ask.answer.className = `ask-answer ${kind}`.trim();
  ask.answer.textContent = text;
}

function sayAloud(text) {
  if (!CAN_SPEAK) return;
  if (speakingBtn) stopSpeaking();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voice = pickVoice();
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}

function needPasscode() {
  ask.passForm.hidden = false;
  ask.passInput.focus();
}

async function askVision(question) {
  if (ask.busy) return;
  if (!ask.url) { showAnswer('Ask Vision isn’t switched on yet.', 'error'); return; }
  const passcode = store(PASS_KEY);
  if (!passcode) { needPasscode(); return; }
  ask.busy = true;
  showAnswer('Thinking…', 'thinking');
  const context = {
    weather: state.weather,
    workout: state.workout,
    news: state.news?.map((n) => ({ source: n.source, title: n.title })) ?? null,
  };
  try {
    const res = await fetch(ask.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-vision-passcode': passcode },
      body: JSON.stringify({ question, context }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) {
      store(PASS_KEY, null);
      showAnswer('That passcode didn’t work. Enter it again.', 'error');
      needPasscode();
      return;
    }
    if (!res.ok) { showAnswer(body.error || 'Something went wrong. Try again.', 'error'); return; }
    showAnswer(body.answer);
    sayAloud(body.answer);
    ask.input.value = '';
  } catch {
    showAnswer('I can’t reach my brain right now. Check the internet and try again.', 'error');
  } finally {
    ask.busy = false;
  }
}

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Recognition) {
  ask.mic.addEventListener('click', () => {
    if (ask.recog) { ask.recog.stop(); return; }
    if (CAN_SPEAK) speechSynthesis.cancel();
    const r = new Recognition();
    r.lang = 'en-NZ';
    r.interimResults = true;
    r.onresult = (e) => {
      const said = [...e.results].map((x) => x[0].transcript).join(' ');
      ask.input.value = said;
      if (e.results[e.results.length - 1].isFinal) { r.stop(); askVision(said.trim()); }
    };
    r.onerror = (e) => { if (e.error === 'not-allowed') showAnswer('Allow the microphone to talk to Vision.', 'error'); };
    r.onend = () => { ask.recog = null; ask.mic.setAttribute('aria-pressed', 'false'); };
    ask.recog = r;
    ask.mic.setAttribute('aria-pressed', 'true');
    showAnswer('Listening…', 'thinking');
    r.start();
  });
} else {
  ask.mic.hidden = true;
}

ask.form.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = ask.input.value.trim();
  if (q) askVision(q);
});

ask.passForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const code = ask.passInput.value.trim();
  if (!code) return;
  store(PASS_KEY, code);
  ask.passInput.value = '';
  ask.passForm.hidden = true;
  const q = ask.input.value.trim();
  if (q) askVision(q); else showAnswer('Saved. What would you like to know?');
});

$('ask-open').addEventListener('click', () => {
  if (typeof ask.dialog.showModal === 'function') ask.dialog.showModal(); else ask.dialog.setAttribute('open', '');
  if (!store(PASS_KEY) && ask.url) needPasscode(); else ask.input.focus();
});
$('ask-close').addEventListener('click', () => ask.dialog.close());
ask.dialog.addEventListener('close', () => {
  ask.recog?.stop();
  if (CAN_SPEAK) speechSynthesis.cancel();
});

loadAskConfig();

/* ---------- Start ---------- */

function every(fn, ms) { fn(); setInterval(fn, ms); }

every(tickClock, 1000);
every(loadWeather, 15 * 60_000);
every(loadNews, 10 * 60_000);
every(loadOura, 15 * 60_000);
every(loadWorkout, 15 * 60_000);
