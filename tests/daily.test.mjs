import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pick, todayVerse, todayQuote, loadLists } from '../src/daily.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));

function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}
let original;
beforeEach(() => {
  original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: makeStorage(), configurable: true, writable: true });
});
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original);
  else delete globalThis.localStorage;
});

const list = Array.from({ length: 10 }, (_, i) => `item${i}`);

test('same day returns the same item', () => {
  assert.equal(pick(list, '2026-12-01'), pick(list, '2026-12-01'));
});

test('consecutive days return different items, including across month boundary', () => {
  for (const [a, b] of [['2026-12-01', '2026-12-02'], ['2026-11-30', '2026-12-01'], ['2026-12-31', '2027-01-01'], ['2028-02-28', '2028-02-29']]) {
    assert.notEqual(pick(list, a), pick(list, b), `${a} vs ${b}`);
  }
  assert.notEqual(pick(['a', 'b'], '2026-11-30'), pick(['a', 'b'], '2026-12-01'));
});

test('empty list returns null', () => {
  assert.equal(pick([], '2026-12-01'), null);
});

test('verses data is valid', () => {
  const v = read('verses.json');
  assert.ok(v.length >= 60);
  for (const x of v) {
    assert.ok(x.ref && x.ref.trim());
    assert.ok(x.text && x.text.trim());
  }
  assert.equal(new Set(v.map((x) => x.ref)).size, v.length);
});

test('quotes data is valid', () => {
  const q = read('quotes.json');
  assert.ok(q.length >= 12);
  for (const x of q) {
    assert.ok(x.text && x.text.trim());
    assert.ok(x.author && x.author.trim());
  }
});

test('favorites are merged into the daily lists', () => {
  globalThis.localStorage.setItem('toby:favorites', JSON.stringify({
    verses: [{ ref: 'Mine 1:1', text: 'my verse' }],
    quotes: [{ text: 'my quote', author: 'Toby' }],
  }));
  const verses = [{ ref: 'A 1:1', text: 'a' }];
  const quotes = [{ text: 'q', author: 'x' }];
  const seen = new Set();
  for (let d = 1; d <= 2; d++) {
    seen.add(todayVerse('2026-12-0' + d, verses).ref);
  }
  assert.deepEqual([...seen].sort(), ['A 1:1', 'Mine 1:1']);
  const qs = new Set([1, 2].map((d) => todayQuote('2026-12-0' + d, quotes).author));
  assert.deepEqual([...qs].sort(), ['Toby', 'x']);
});

test('loadLists returns empty arrays when fetch fails', async () => {
  const out = await loadLists(async () => { throw new Error('offline'); });
  assert.deepEqual(out, { verses: [], quotes: [] });
});

test('loadLists returns parsed lists', async () => {
  const out = await loadLists(async (u) => ({ ok: true, json: async () => [u] }));
  assert.deepEqual(out, { verses: ['data/verses.json'], quotes: ['data/quotes.json'] });
});
