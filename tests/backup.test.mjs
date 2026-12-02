import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { load, save, keys } from '../src/store.js';
import { exportAll, importAll } from '../src/backup.js';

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
const fresh = () => Object.defineProperty(globalThis, 'localStorage', { value: makeStorage(), configurable: true, writable: true });
let original;
beforeEach(() => {
  original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  fresh();
});
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original);
  else delete globalThis.localStorage;
});

test('round trip restores every key', () => {
  save('goals', [{ id: 'a', text: 'Run', done: false }]);
  save('money', { netWorth: 100, goal: null });
  const json = exportAll();
  const parsed = JSON.parse(json);
  assert.equal(parsed.version, 1);
  assert.ok(parsed.exported);
  fresh();
  assert.equal(importAll(json), true);
  assert.deepEqual(load('goals', null), [{ id: 'a', text: 'Run', done: false }]);
  assert.deepEqual(load('money', null), { netWorth: 100, goal: null });
});
test('bad JSON returns false and touches nothing', () => {
  save('goals', [1]);
  assert.equal(importAll('{bad'), false);
  assert.deepEqual(keys(), ['goals']);
  assert.deepEqual(load('goals', null), [1]);
});
test('wrong version or shape returns false and touches nothing', () => {
  save('goals', [1]);
  for (const bad of [{ version: 2, data: { a: 1 } }, { version: 1 }, { version: 1, data: [] }, { version: 1, data: null }, [], null, 5]) {
    assert.equal(importAll(JSON.stringify(bad)), false);
  }
  assert.deepEqual(keys(), ['goals']);
});
test('empty and non-string input return false', () => {
  assert.equal(importAll(''), false);
  assert.equal(importAll(undefined), false);
});
test('unknown and junk keys are ignored', () => {
  assert.equal(importAll(JSON.stringify({ version: 1, data: { junk: 1, '': 2, __proto__x: 3, goals: [] } })), true);
  assert.deepEqual(keys(), ['goals']);
});
test('null and wrong-typed values are skipped, never replacing good data', () => {
  save('mood', { '2026-12-01': { score: 3 } });
  save('goals', [{ id: 'a', text: 'T', done: false }]);
  assert.equal(importAll(JSON.stringify({ version: 1, data: { mood: null, goals: { x: 1 }, money: [], newsTopic: 5 } })), true);
  assert.deepEqual(load('mood', null), { '2026-12-01': { score: 3 } });
  assert.deepEqual(load('goals', null), [{ id: 'a', text: 'T', done: false }]);
  assert.deepEqual(keys().sort(), ['goals', 'mood']);
});
test('mood as an array is rejected', () => {
  importAll(JSON.stringify({ version: 1, data: { mood: [1] } }));
  assert.equal(load('mood', 'none'), 'none');
});
test('caches are not exported or imported', () => {
  save('feedCache', { a: 1 }); save('weather', { a: 1 }); save('watchlistCache', { a: 1 }); save('goals', []);
  assert.deepEqual(Object.keys(JSON.parse(exportAll()).data), ['goals']);
  importAll(JSON.stringify({ version: 1, data: { feedCache: { b: 1 } } }));
  assert.deepEqual(load('feedCache', null), { a: 1 });
});
test('export skips unparseable keys instead of writing null', () => {
  globalThis.localStorage.setItem('toby:mood', '{bad');
  save('goals', []);
  assert.deepEqual(Object.keys(JSON.parse(exportAll()).data), ['goals']);
});
test('a failed write returns false', () => {
  const m = makeStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: { ...m, getItem: m.getItem, key: m.key, get length() { return m.length; }, setItem() { throw new Error('quota'); } }, configurable: true, writable: true });
  assert.equal(importAll(JSON.stringify({ version: 1, data: { goals: [] } })), false);
});
