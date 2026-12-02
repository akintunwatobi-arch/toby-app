// Builds data/feed.json (news + stock quotes). Run: node scripts/build-feed.mjs
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const gn = (q) => ({ name: 'Google News', url: `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en` });
export const SOURCES = {
  business: [gn('business news when:2d'), { name: 'BBC', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
    { name: 'CNBC', url: 'https://www.cnbc.com/id/10001147/device/rss/rss.html' }, { name: 'MarketWatch', url: 'https://feeds.marketwatch.com/marketwatch/topstories/' },
    { name: 'NPR', url: 'https://feeds.npr.org/1006/rss.xml' }],
  sneaker: [gn('sneaker releases OR sneaker news when:7d'), { name: 'Sneaker News', url: 'https://sneakernews.com/feed/' },
    { name: 'Highsnobiety', url: 'https://www.highsnobiety.com/feed/' }, { name: 'Hypebeast', url: 'https://hypebeast.com/feed' }],
  tech: [gn('technology news when:2d'), { name: 'BBC', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml' },
    { name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml' }, { name: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/index' }],
  world: [gn('world news when:2d'), { name: 'BBC', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
    { name: 'NPR', url: 'https://feeds.npr.org/1004/rss.xml' }, { name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml' }],
};

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const safeCode = (n, orig) => { try { return String.fromCodePoint(n); } catch { return orig; } };
const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (m, h) => safeCode(parseInt(h, 16), m))
  .replace(/&#(\d+);/g, (m, d) => safeCode(+d, m))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
const clean = (s) => decode(s.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')).replace(/\s+/g, ' ').trim();
const tag = (block, name) => {
  const m = block.match(new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i'));
  return m ? clean(m[1]) : '';
};

export function parseFeed(xml, topic) {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || [];
  const items = [];
  for (const b of blocks) {
    let title = tag(b, 'title');
    let link = tag(b, 'link');
    if (!link) {
      const alt = b.match(/<link\b[^>]*rel=["']alternate["'][^>]*>/i) || b.match(/<link\b[^>]*>/i);
      link = alt ? (alt[0].match(/href=["']([^"']+)["']/i) || [])[1] || '' : '';
      link = decode(link);
    }
    let source = tag(b, 'source');
    if (source) { const sfx = ' - ' + source; if (title.endsWith(sfx)) title = title.slice(0, -sfx.length); }
    else if (/news\.google\./.test(link) || topic === 'google') {
      const i = title.lastIndexOf(' - ');
      if (i > 0) { source = title.slice(i + 3); title = title.slice(0, i); }
    }
    const d = new Date(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date'));
    if (!title || !link || isNaN(d)) continue;
    items.push({ title, link, source, published: d.toISOString() });
  }
  return items;
}

const norm = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function dedupe(items) {
  const seen = new Set();
  return items.filter((i) => { const k = norm(i.title); if (seen.has(k)) return false; seen.add(k); return true; });
}

// sources: { topic: [url | {url,name}] }; fetchFn(url) -> xml text; onFail(url, err)
export async function collectNews(sources, fetchFn, onFail = () => {}) {
  const out = {};
  for (const [topic, list] of Object.entries(sources)) {
    const results = await Promise.all(list.map(async (s) => {
      const { url, name = '' } = typeof s === 'string' ? { url: s } : s;
      try {
        return parseFeed(await fetchFn(url), topic).map((i) => ({ ...i, source: i.source || name }));
      } catch (e) { onFail(url, e); return []; }
    }));
    const all = results.flat().filter((i) => i.link.startsWith('https://'))
      .sort((a, b) => b.published.localeCompare(a.published));
    out[topic] = dedupe(all).slice(0, 12);
  }
  return out;
}

// Yahoo chart payload -> {symbol, price, changePct}
export function parseQuote(json) {
  const m = json?.chart?.result?.[0]?.meta;
  if (!m || !Number.isFinite(m.regularMarketPrice)) throw new Error('no quote');
  let pct = m.regularMarketChangePercent;
  if (!Number.isFinite(pct)) {
    if (!(Number.isFinite(m.chartPreviousClose) && m.chartPreviousClose > 0)) throw new Error('no quote');
    pct = (m.regularMarketPrice / m.chartPreviousClose - 1) * 100;
  }
  return { symbol: m.symbol, price: m.regularMarketPrice, changePct: Math.round(pct * 100) / 100 };
}

// Keep old data for any topic/quotes that came back empty.
export function mergeWithPrevious(prev, next) {
  const news = {};
  for (const t of Object.keys(next.news)) news[t] = next.news[t].length ? next.news[t] : Array.isArray(prev?.news?.[t]) ? prev.news[t] : [];
  return { ...next, news, quotes: next.quotes.length ? next.quotes : Array.isArray(prev?.quotes) ? prev.quotes : [] };
}

// Missing or corrupt file -> null.
export async function readPreviousFeed(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return null; }
}

export const isEmptyFeed = (f) => !f.quotes.length && Object.values(f.news).every((v) => !v.length);
export const feedChanged = (prev, next) => !prev || JSON.stringify([prev.news, prev.quotes]) !== JSON.stringify([next.news, next.quotes]);

const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; toby-feed-builder)' };
const getText = async (url) => {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
};

export async function collectQuotes(watchlist, fetchFn, onFail = () => {}) {
  const res = await Promise.all(watchlist.items.map(async (w) => {
    try {
      const q = parseQuote(JSON.parse(await fetchFn(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(w.symbol)}?range=1d&interval=1d`)));
      return { symbol: w.symbol, name: w.name, price: q.price, changePct: q.changePct };
    } catch (e) { onFail(w.symbol, e); return null; }
  }));
  return res.filter(Boolean);
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const failed = [];
  const onFail = (what, e) => { failed.push(what); console.error('FAILED', what, '-', e.message); };
  const watchlist = JSON.parse(await readFile(path.join(root, 'data/watchlist.json'), 'utf8'));
  const [news, quotes] = await Promise.all([collectNews(SOURCES, getText, onFail), collectQuotes(watchlist, getText, onFail)]);
  const file = path.join(root, 'data/feed.json');
  const prev = await readPreviousFeed(file);
  const fresh = { updated: new Date().toISOString(), news, quotes };
  if (isEmptyFeed(fresh)) { console.error('Every source failed; keeping old feed.'); process.exitCode = 1; return; }
  const feed = mergeWithPrevious(prev, fresh);
  if (!feedChanged(prev, feed)) { console.log('No change; feed not rewritten.'); return; }
  await mkdir(path.join(root, 'data'), { recursive: true });
  await writeFile(file, JSON.stringify(feed, null, 1) + '\n');
  console.log(Object.entries(feed.news).map(([k, v]) => `${k}:${v.length}`).join(' '), `quotes:${feed.quotes.length}`, `failed:${failed.length ? failed.join(', ') : 'none'}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
