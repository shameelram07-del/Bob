// Top headlines from NZ RSS feeds. No API key needed.
import { cached } from './cache.js';

// Edit this list to change sources. Each feed fails on its own without
// breaking the others.
export const FEEDS = [
  { source: 'RNZ', url: 'https://www.rnz.co.nz/rss/national.xml' },
  { source: 'NZ Herald', url: 'https://www.nzherald.co.nz/arc/outboundfeeds/rss/curated/78/?outputType=xml' },
];

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function clean(text = '') {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
      if (e[0] === '#') {
        const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? clean(m[1]) : '';
}

// Trim to whole words so read-aloud summaries stay short.
function shorten(text, max) {
  if (!text || text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:.\s]+$/, '')}…`;
}

export function parseRss(xml, source) {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  return items.map((item) => {
    const date = Date.parse(tag(item, 'pubDate'));
    return {
      source,
      title: tag(item, 'title'),
      link: tag(item, 'link'),
      summary: shorten(tag(item, 'description'), 320),
      published: Number.isFinite(date) ? new Date(date).toISOString() : null,
    };
  }).filter((i) => i.title);
}

async function fetchFeed({ source, url }) {
  const res = await fetch(url, {
    headers: { 'user-agent': 'Vision home dashboard' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`${source}: HTTP ${res.status}`);
  return parseRss(await res.text(), source);
}

// Take the newest few from each feed, then mix them by time.
export async function getNews({ perFeed = 2, total = 4 } = {}) {
  return cached('news', 10 * 60_000, async () => {
    const results = await Promise.allSettled(FEEDS.map(fetchFeed));
    const picked = results.flatMap((r) => (r.status === 'fulfilled' ? r.value.slice(0, perFeed) : []));
    const errors = results.filter((r) => r.status === 'rejected').map((r) => String(r.reason?.message ?? r.reason));
    if (!picked.length) throw new Error(`No news: ${errors.join('; ')}`);
    picked.sort((a, b) => (b.published ?? '').localeCompare(a.published ?? ''));
    return { items: picked.slice(0, total), errors };
  });
}
