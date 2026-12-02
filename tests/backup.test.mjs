import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { load, save, keys } from '../src/store.js';
import { exportAll, importAll, restoreMessage, markBackup, backupDue, hasRealData, markFirstUse, backupData } from '../src/backup.js';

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
  assert.equal(importAll(json).ok, true);
  assert.deepEqual(load('goals', null), [{ id: 'a', text: 'Run', done: false }]);
  assert.deepEqual(load('money', null), { netWorth: 100, goal: null });
});
test('bad JSON returns false and touches nothing', () => {
  save('goals', [1]);
  assert.deepEqual(importAll('{bad'), { valid: false, ok: false, written: 0, failed: 0 });
  assert.deepEqual(keys(), ['goals']);
  assert.deepEqual(load('goals', null), [1]);
});
test('wrong version or shape returns false and touches nothing', () => {
  save('goals', [1]);
  for (const bad of [{ version: 2, data: { a: 1 } }, { version: 1 }, { version: 1, data: [] }, { version: 1, data: null }, [], null, 5]) {
    assert.equal(importAll(JSON.stringify(bad)).valid, false);
  }
  assert.deepEqual(keys(), ['goals']);
});
test('empty and non-string input return false', () => {
  assert.equal(importAll('').valid, false);
  assert.equal(importAll(undefined).valid, false);
});
test('unknown and junk keys are ignored', () => {
  assert.deepEqual(importAll(JSON.stringify({ version: 1, data: { junk: 1, '': 2, __proto__x: 3, goals: [] } })), { valid: true, ok: true, written: 1, failed: 0 });
  assert.deepEqual(keys(), ['goals']);
});
test('null and wrong-typed values are skipped, never replacing good data', () => {
  save('mood', { '2026-12-01': { score: 3 } });
  save('goals', [{ id: 'a', text: 'T', done: false }]);
  assert.equal(importAll(JSON.stringify({ version: 1, data: { mood: null, goals: { x: 1 }, money: [], newsTopic: 5 } })).written, 0);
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
  assert.deepEqual(importAll(JSON.stringify({ version: 1, data: { goals: [] } })), { valid: true, ok: false, written: 0, failed: 1 });
});

test('empty data and all-junk keys are valid but not ok', () => {
  for (const data of [{}, { junk: 1, other: [] }]) {
    assert.deepEqual(importAll(JSON.stringify({ version: 1, data })), { valid: true, ok: false, written: 0, failed: 0 });
  }
  assert.deepEqual(keys(), []);
});
test('partial failure counts written and failed', () => {
  const m = makeStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: m.getItem, key: m.key, get length() { return m.length; }, setItem(k, v) { if (k === 'toby:money') throw new Error('quota'); m.setItem(k, v); } }, configurable: true, writable: true });
  const r = importAll(JSON.stringify({ version: 1, data: { goals: [], money: {}, mood: {} } }));
  assert.deepEqual(r, { valid: true, ok: false, written: 2, failed: 1 });
});
test('restoreMessage picks the right text', () => {
  assert.equal(restoreMessage({ valid: false, ok: false, written: 0, failed: 0 }), "That file isn't a Toby backup");
  assert.equal(restoreMessage({ valid: true, ok: false, written: 0, failed: 0 }), 'That backup has no data I can restore');
  assert.equal(restoreMessage({ valid: true, ok: false, written: 2, failed: 1 }), "Couldn't save everything. Some data may not be restored.");
  assert.equal(restoreMessage({ valid: true, ok: true, written: 2, failed: 0 }), 'Restored');
});

test('ideas and lastBackupAt round trip; wrong types are rejected', () => {
  save('ideas', [{ id: 'i', text: 'owls', date: '2026-12-01' }]);
  markBackup(new Date('2026-12-01T10:00:00Z'));
  const json = exportAll();
  assert.equal(JSON.parse(json).data.lastBackupAt, '2026-12-01T10:00:00.000Z');
  fresh();
  assert.equal(importAll(json).ok, true);
  assert.equal(load('lastBackupAt', null), '2026-12-01T10:00:00.000Z');
  assert.equal(load('ideas', null).length, 1);
  importAll(JSON.stringify({ version: 1, data: { ideas: {}, lastBackupAt: 5 } }));
  assert.equal(load('lastBackupAt', null), '2026-12-01T10:00:00.000Z');
  assert.equal(load('ideas', null).length, 1);
});

test('backupDue: never, junk, over 7 days, fresh, future', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const D = { tasks: [{ id: 'a' }] };
  assert.equal(backupDue(null, now, D), true);
  assert.equal(backupDue(undefined, now, D), true);
  assert.equal(backupDue('garbage', now, D), true);
  assert.equal(backupDue(5, now, D), true);
  assert.equal(backupDue('2026-12-03T11:59:00Z', now, D), true);
  assert.equal(backupDue('2026-12-03T12:00:00Z', now, D), false);
  assert.equal(backupDue('2026-12-09T12:00:00Z', now, D), false);
  assert.equal(backupDue('2027-01-01T00:00:00Z', now, D), false);
});

test('markBackup stores an ISO time', () => {
  markBackup(new Date('2026-12-01T10:00:00Z'));
  assert.equal(load('lastBackupAt', null), '2026-12-01T10:00:00.000Z');
});

test('backupDue: new install with no data is never due', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  assert.equal(backupDue(null, now), false);
  assert.equal(backupDue(null, now, { firstUsedAt: '2026-12-10T09:00:00Z', tasks: [], habitDone: {}, mood: { d: { score: 3 } } }), false);
});
test('backupDue: install 3+ days old counts as real data', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  assert.equal(backupDue(null, now, { firstUsedAt: '2026-12-07T12:00:00Z' }), true);
  assert.equal(backupDue(null, now, { firstUsedAt: '2026-12-07T12:00:01Z' }), false);
});
test('backupDue: each kind of saved data counts', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  for (const d of [{ tasks: [{}] }, { habitDone: { a: ['m1'] } }, { videos: [{}] }, { ideas: [{}] }, { mood: { a: { note: 'hi' } } }, { workoutLog: { a: 'Push' } }, { meals: { a: [{}] } }]) assert.equal(backupDue(null, now, d), true, JSON.stringify(d));
  for (const d of [{ habitDone: { a: [] } }, { mood: { a: { note: '  ' } } }, { workoutLog: {} }, { meals: { a: [] } }]) assert.equal(backupDue(null, now, d), false, JSON.stringify(d));
});
test('backupDue: recent backup is not due, old backup is, even with data', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const D = { tasks: [{}] };
  assert.equal(backupDue('2026-12-08T12:00:00Z', now, D), false);
  assert.equal(backupDue('2026-11-20T12:00:00Z', now, D), true);
});
test('backupDue and hasRealData survive bad stored values', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  for (const bad of [null, 5, 'x', [], { firstUsedAt: 5, tasks: 'x', habitDone: 7, mood: [1], meals: null, workoutLog: [1] }, { firstUsedAt: 'garbage' }, { mood: { a: null } }]) {
    assert.equal(hasRealData(bad, now), false);
    assert.equal(backupDue(null, now, bad), false);
  }
});
test('markFirstUse stores once and repairs junk; backupData reads keys', () => {
  markFirstUse(new Date('2026-12-01T10:00:00Z'));
  markFirstUse(new Date('2026-12-05T10:00:00Z'));
  assert.equal(load('firstUsedAt', null), '2026-12-01T10:00:00.000Z');
  save('firstUsedAt', 'junk');
  markFirstUse(new Date('2026-12-05T10:00:00Z'));
  assert.equal(load('firstUsedAt', null), '2026-12-05T10:00:00.000Z');
  assert.equal(backupData().firstUsedAt, '2026-12-05T10:00:00.000Z');
  assert.equal('firstUsedAt' in JSON.parse(exportAll()).data, true);
});
