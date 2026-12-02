import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { defaultPlan, cleanPlan, planFor, dayIndex, cleanLog, logEntries, workoutStreak, cleanMeals, mealsOn, dayTotal, last7Totals, cleanCalGoal, pct, parseCal } from '../src/tabs/health-logic.js';
import { save, load } from '../src/store.js';
import { exportAll, importAll } from '../src/backup.js';

test('default plan has 7 days and Monday-first index', () => {
  assert.equal(defaultPlan().length, 7);
  assert.equal(dayIndex('2026-11-30'), 0); // Monday
  assert.equal(dayIndex('2026-12-06'), 6); // Sunday
  assert.equal(planFor(null, '2026-11-30'), 'Push day');
});
test('cleanPlan guards bad and old data', () => {
  assert.deepEqual(cleanPlan(null), defaultPlan());
  assert.deepEqual(cleanPlan({ a: 1 }), defaultPlan());
  assert.deepEqual(cleanPlan('x'), defaultPlan());
  const p = cleanPlan(['A', 5, null, ' B ']); // short, wrong types
  assert.equal(p.length, 7);
  assert.deepEqual(p.slice(0, 4), ['A', 'Pull day', 'Legs', 'B']);
  assert.equal(cleanPlan(['x'.repeat(200)])[0].length, 60);
});
test('cleanLog keeps only date keys with string values', () => {
  assert.deepEqual(cleanLog([1]), {});
  assert.deepEqual(cleanLog(null), {});
  assert.deepEqual(cleanLog({ '2026-12-01': 'Push', bad: 'x', '2026-12-02': 5 }), { '2026-12-01': 'Push' });
});
test('logEntries are newest first and limited', () => {
  const log = { '2026-12-01': 'a', '2026-12-03': 'c', '2026-12-02': 'b' };
  assert.deepEqual(logEntries(log, 2), [{ day: '2026-12-03', what: 'c' }, { day: '2026-12-02', what: 'b' }]);
});
test('workoutStreak counts consecutive days', () => {
  const log = { '2026-12-01': 'a', '2026-11-30': 'b', '2026-11-29': 'c', '2026-11-27': 'd' };
  assert.equal(workoutStreak(log, '2026-12-01'), 3);
  assert.equal(workoutStreak(log, '2026-12-02'), 3); // today not done yet keeps the streak
  assert.equal(workoutStreak(log, '2026-12-04'), 0);
  assert.equal(workoutStreak(null, '2026-12-01'), 0);
  assert.equal(workoutStreak({ '2026-12-01': 5 }, '2026-12-01'), 0);
});
test('cleanMeals drops bad meals, days and shapes', () => {
  assert.deepEqual(cleanMeals([]), {});
  assert.deepEqual(cleanMeals(null), {});
  const m = cleanMeals({
    '2026-12-01': [{ id: 'a', name: 'Eggs', cal: 300 }, { id: 'b', name: 'Bad', cal: -5 }, { id: 'c', name: 'NaN', cal: 'x' }, null, { name: 'noid', cal: 1 }],
    nope: [{ id: 'z', name: 'Z', cal: 1 }],
    '2026-12-02': 'str',
  });
  assert.deepEqual(m, { '2026-12-01': [{ id: 'a', name: 'Eggs', cal: 300 }] });
});
test('dayTotal and mealsOn', () => {
  const meals = { '2026-12-01': [{ id: 'a', name: 'A', cal: 300 }, { id: 'b', name: 'B', cal: 450 }] };
  assert.equal(dayTotal(meals, '2026-12-01'), 750);
  assert.equal(dayTotal(meals, '2026-12-02'), 0);
  assert.equal(dayTotal(undefined, '2026-12-02'), 0);
  assert.deepEqual(mealsOn(meals, '2026-12-05'), []);
});
test('last7Totals covers 7 days ending today, oldest first', () => {
  const meals = { '2026-12-01': [{ id: 'a', name: 'A', cal: 500 }], '2026-11-25': [{ id: 'b', name: 'B', cal: 99 }], '2026-11-24': [{ id: 'c', name: 'C', cal: 7 }] };
  const t = last7Totals(meals, '2026-12-01');
  assert.equal(t.length, 7);
  assert.equal(t[0].day, '2026-11-25');
  assert.equal(t[0].total, 99); // 6 days back is included
  assert.equal(t[6].day, '2026-12-01');
  assert.equal(t[6].total, 500);
  assert.equal(t[6].letter, 'T'); // Tuesday
  assert.equal(t.some((x) => x.day === '2026-11-24'), false); // 7 days back is not
});
test('goal, percent and calorie parsing', () => {
  assert.equal(cleanCalGoal(2000), 2000);
  for (const bad of [0, -1, NaN, '2000', null, undefined, 99999]) assert.equal(cleanCalGoal(bad), null);
  assert.equal(pct(500, 2000), 25);
  assert.equal(pct(5000, 2000), 100); // capped
  assert.equal(pct(500, null), 0);
  assert.equal(pct(-5, 2000), 0);
  assert.equal(parseCal(' 350 '), 350);
  for (const bad of ['', 'abc', '-1', '1.5', '999999', ' ']) assert.equal(parseCal(bad), null);
});

// ---- backup round trip for the new keys ----
function makeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
const fresh = () => Object.defineProperty(globalThis, 'localStorage', { value: makeStorage(), configurable: true, writable: true });
let original;
beforeEach(() => { original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'); fresh(); });
afterEach(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });

test('health keys round-trip through backup', () => {
  const data = { workoutPlan: defaultPlan(), workoutLog: { '2026-12-01': 'Push' }, meals: { '2026-12-01': [{ id: 'a', name: 'Eggs', cal: 300 }] }, calGoal: 2200 };
  for (const [k, v] of Object.entries(data)) save(k, v);
  const json = exportAll();
  assert.deepEqual(JSON.parse(json).data, data);
  fresh();
  assert.equal(importAll(json).written, 4);
  for (const [k, v] of Object.entries(data)) assert.deepEqual(load(k, null), v);
});
test('wrong-typed health values in a backup are skipped', () => {
  save('calGoal', 1800);
  const r = importAll(JSON.stringify({ version: 1, data: { workoutPlan: 'x', workoutLog: [], meals: [], calGoal: '2000' } }));
  assert.equal(r.written, 0);
  assert.equal(load('calGoal', null), 1800);
  assert.equal(load('workoutPlan', 'none'), 'none');
});
