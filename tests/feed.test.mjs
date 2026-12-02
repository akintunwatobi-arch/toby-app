import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, dedupe, collectNews, parseQuote } from '../scripts/build-feed.mjs';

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
