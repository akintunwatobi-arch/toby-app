import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { load, save, keys } from '../src/store.js';

// Map-based localStorage shim, installed on globalThis at call time.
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

test('save then load round-trips a value', () => {
  save('tasks', [{ id: 1, title: 'water plants' }]);
  assert.deepEqual(load('tasks', []), [{ id: 1, title: 'water plants' }]);
});

test('load returns fallback when key is missing', () => {
  assert.deepEqual(load('missing', { a: 1 }), { a: 1 });
});

test('load returns fallback for corrupt JSON', () => {
  globalThis.localStorage.setItem('toby:bad', '{bad');
  assert.equal(load('bad', 'fallback'), 'fallback');
});

test('load and save never throw when storage throws', () => {
  globalThis.localStorage = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('quota'); },
    key() { throw new Error('denied'); },
    length: 0,
  };
  assert.equal(load('x', 7), 7);
  assert.doesNotThrow(() => save('x', 1));
  assert.deepEqual(keys(), []);
});

test('keys are stored with a toby: prefix', () => {
  save('streak', 3);
  assert.equal(globalThis.localStorage.getItem('toby:streak'), '3');
  assert.equal(globalThis.localStorage.getItem('streak'), null);
});

test('keys() lists saved keys without the prefix', () => {
  save('tasks', []);
  save('settings', { theme: 'dark' });
  globalThis.localStorage.setItem('other-app', 'x');
  assert.deepEqual(keys().sort(), ['settings', 'tasks']);
});

test('keys() is empty when nothing is saved', () => {
  assert.deepEqual(keys(), []);
});
