import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseFeed, dedupe, collectNews, parseQuote, mergeWithPrevious, isEmptyFeed, feedChanged, readPreviousFeed } from '../scripts/build-feed.mjs';

const RSS = `<?xml version="1.0"?><rss><channel><title>x</title>
<item><title><![CDATA[Nike & Jordan drop &amp; more - Sneaker Site]]></title><link>https://a.test/1</link>
<pubDate>Mon, 30 Nov 2026 12:00:00 GMT</pubDate><source url="https://s.test">Sneaker Site</source></item>
<item><title>It&#39;s a plain item</title><link>https://a.test/2</link><pubDate>Sun, 29 Nov 2026 12:00:00 GMT</pubDate></item>
</channel></rss>`;
const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom story</title>
<link rel="alternate" href="https://b.test/x"/><published>2026-11-30T10:00:00Z</published></entry></feed>`;

test('parseFeed RSS: CDATA, entities, source suffix', () => {
  const [a, b] = parseFeed(RSS, 'sneaker');
  assert.equal(a.title, 'Nike & Jordan drop & more');
  assert.equal(a.source, 'Sneaker Site');
  assert.equal(a.link, 'https://a.test/1');
  assert.equal(a.published, '2026-11-30T12:00:00.000Z');
  assert.equal(b.title, "It's a plain item");
});

test('parseFeed Atom', () => {
  const [a] = parseFeed(ATOM, 'tech');
  assert.deepEqual(a, { title: 'Atom story', link: 'https://b.test/x', source: '', published: '2026-11-30T10:00:00.000Z' });
});

test('dedupe ignores case and punctuation', () => {
  const r = dedupe([{ title: 'Big News!' }, { title: 'big news' }, { title: 'Other' }]);
  assert.equal(r.length, 2);
});

test('a dead source still yields the others', async () => {
  const sources = { tech: ['https://dead.test/f', 'https://ok.test/f'], world: ['https://ok.test/f'] };
  const fake = async (url) => { if (url.includes('dead')) throw new Error('boom'); return ATOM; };
  const failed = [];
  const news = await collectNews(sources, fake, (u) => failed.push(u));
  assert.equal(news.tech.length, 1);
  assert.equal(news.world.length, 1);
  assert.deepEqual(failed, ['https://dead.test/f']);
});

test('parseQuote reads price and percent change', () => {
  const json = { chart: { result: [{ meta: { symbol: 'VOO', regularMarketPrice: 679.33, regularMarketChangePercent: 0.965 } }] } };
  assert.deepEqual(parseQuote(json), { symbol: 'VOO', price: 679.33, changePct: 0.97 });
  assert.throws(() => parseQuote({ chart: { result: null } }));
});

const q = (meta) => ({ chart: { result: [{ meta: { symbol: 'X', ...meta } }] } });
test('parseQuote fallback computes percent from previous close', () => {
  assert.equal(parseQuote(q({ regularMarketPrice: 110, chartPreviousClose: 100 })).changePct, 10);
});
test('parseQuote rejects zero, missing or bad previous close and bad price', () => {
  assert.throws(() => parseQuote(q({ regularMarketPrice: 110, chartPreviousClose: 0 })), /no quote/);
  assert.throws(() => parseQuote(q({ regularMarketPrice: 110 })), /no quote/);
  assert.throws(() => parseQuote(q({ regularMarketPrice: 110, chartPreviousClose: -5 })), /no quote/);
  assert.throws(() => parseQuote(q({ chartPreviousClose: 100 })), /no quote/);
  assert.throws(() => parseQuote(q({ regularMarketPrice: NaN, chartPreviousClose: 100 })), /no quote/);
});

test('invalid numeric entity is left as text, not thrown', () => {
  const xml = '<rss><item><title>Bad &#99999999; ok</title><link>https://a.test/1</link><pubDate>Mon, 30 Nov 2026 12:00:00 GMT</pubDate></item></rss>';
  assert.equal(parseFeed(xml, 't')[0].title, 'Bad &#99999999; ok');
});

const it = (t) => ({ title: t, link: 'https://x.test/' + t, source: 's', published: '2026-11-30T00:00:00.000Z' });
test('mergeWithPrevious keeps old topics and quotes when new ones are empty', () => {
  const prev = { updated: 'old', news: { a: [it('old-a')], b: [it('old-b')] }, quotes: [{ symbol: 'V', price: 1, changePct: 0 }] };
  const next = { updated: 'new', news: { a: [it('new-a')], b: [] }, quotes: [] };
  const m = mergeWithPrevious(prev, next);
  assert.equal(m.news.a[0].title, 'new-a');
  assert.equal(m.news.b[0].title, 'old-b');
  assert.equal(m.quotes[0].symbol, 'V');
  assert.equal(m.updated, 'new');
  assert.deepEqual(mergeWithPrevious(null, next).news.b, []);
});
test('isEmptyFeed true only when everything is empty', () => {
  assert.equal(isEmptyFeed({ news: { a: [], b: [] }, quotes: [] }), true);
  assert.equal(isEmptyFeed({ news: { a: [], b: [] }, quotes: [{}] }), false);
});
test('feedChanged ignores the updated timestamp', () => {
  const a = { updated: '1', news: { a: [it('x')] }, quotes: [] };
  assert.equal(feedChanged(a, { ...a, updated: '2' }), false);
  assert.equal(feedChanged(a, { ...a, news: { a: [it('y')] } }), true);
  assert.equal(feedChanged(null, a), true);
});

test('readPreviousFeed: missing -> null, corrupt -> null, valid -> object', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'feed-'));
  assert.equal(await readPreviousFeed(path.join(dir, 'nope.json')), null);
  await writeFile(path.join(dir, 'bad.json'), '{"news": {');
  assert.equal(await readPreviousFeed(path.join(dir, 'bad.json')), null);
  await writeFile(path.join(dir, 'ok.json'), '{"quotes":[]}');
  assert.deepEqual(await readPreviousFeed(path.join(dir, 'ok.json')), { quotes: [] });
});
test('mergeWithPrevious ignores non-array previous values', () => {
  const next = { news: { a: [] }, quotes: [] };
  const m = mergeWithPrevious({ news: { a: 'oops' }, quotes: {} }, next);
  assert.deepEqual(m.news.a, []);
  assert.deepEqual(m.quotes, []);
});
