import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekKey, last7, journalEntries, recentReviews, cleanGoals, cleanFavorites, isSunday } from '../src/tabs/me-logic.js';

test('weekKey returns the Monday', () => {
  assert.equal(weekKey('2026-12-02'), '2026-11-30'); // Wed -> Mon across month boundary
  assert.equal(weekKey('2026-11-30'), '2026-11-30'); // Monday itself
  assert.equal(weekKey('2026-12-06'), '2026-11-30'); // Sunday belongs to the week that began Monday
  assert.equal(weekKey('2026-12-07'), '2026-12-07'); // next Monday starts a new week
  assert.equal(weekKey('2027-01-01'), '2026-12-28'); // year boundary
});
test('isSunday', () => {
  assert.equal(isSunday('2026-12-06'), true);
  assert.equal(isSunday('2026-12-07'), false);
});
test('last7 spans month boundary, oldest first, blanks null', () => {
  const r = last7({ '2026-12-01': { score: 4 }, '2026-11-29': { score: 2 } }, '2026-12-02');
  assert.deepEqual(r.map((x) => x.day), ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
  assert.deepEqual(r.map((x) => x.letter), ['T', 'F', 'S', 'S', 'M', 'T', 'W']);
  assert.deepEqual(r.map((x) => x.score), [null, null, null, 2, null, 4, null]);
});
test('last7 ignores bad scores and non-objects', () => {
  const r = last7({ '2026-12-02': { score: 9 }, '2026-12-01': 'x', '2026-11-30': null }, '2026-12-02');
  assert.ok(r.every((x) => x.score === null));
  assert.equal(last7(null, '2026-12-02').length, 7);
});
test('journalEntries newest first, only notes, last n days', () => {
  const m = { '2026-12-02': { score: 3, note: 'today' }, '2026-12-01': { score: 4 }, '2026-11-25': { note: 'older' }, '2026-11-10': { note: 'too old' }, '2026-11-30': { note: '  ' } };
  assert.deepEqual(journalEntries(m, '2026-12-02', 14), [{ day: '2026-12-02', note: 'today' }, { day: '2026-11-25', note: 'older' }]);
  assert.deepEqual(journalEntries(undefined, '2026-12-02', 14), []);
});
test('recentReviews newest first, limited, cleaned', () => {
  const r = { '2026-11-02': { wins: 'a' }, '2026-11-09': { wins: 'b', lessons: 'l', next3: ['x', 'y'] }, '2026-11-16': 5, '2026-11-23': { wins: 'c' }, '2026-11-30': { wins: 'd' }, '2026-12-07': { wins: 'e' } };
  const out = recentReviews(r, 4);
  assert.deepEqual(out.map((x) => x.week), ['2026-12-07', '2026-11-30', '2026-11-23', '2026-11-09']);
  assert.deepEqual(out[3].next3, ['x', 'y', '']);
  assert.deepEqual(recentReviews(null, 4), []);
  assert.deepEqual(recentReviews({ junk: { wins: 'x' }, '2026-13': { wins: 'y' }, '2026-11-30': { wins: 'z' } }, 4).map((x) => x.week), ['2026-11-30']);
});
test('cleanGoals and cleanFavorites guard stored data', () => {
  assert.deepEqual(cleanGoals([{ id: 'a', text: 'T', done: 1 }, null, { text: 5 }, 'x']), [{ id: 'a', text: 'T', done: true }]);
  assert.deepEqual(cleanGoals('bad'), []);
  assert.deepEqual(cleanFavorites(null), { verses: [], quotes: [] });
  assert.deepEqual(cleanFavorites({ verses: [{ ref: 'R', text: 'T' }, { ref: 1 }], quotes: 'x' }), { verses: [{ ref: 'R', text: 'T' }], quotes: [] });
});
