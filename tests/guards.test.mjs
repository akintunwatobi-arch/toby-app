import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asArray, asObject, isObj } from '../src/guards.js';

const task = (t) => isObj(t) && typeof t.id === 'string' && typeof t.text === 'string';

test('asArray keeps only valid elements', () => {
  assert.deepEqual(asArray([null, 5, { id: 'a', text: 'T' }, { id: 1 }], task), [{ id: 'a', text: 'T' }]);
});
test('asArray returns [] for non-arrays', () => {
  for (const bad of [{}, 'x', 5, null, undefined]) assert.deepEqual(asArray(bad, task), []);
});
test('asArray survives a validator that throws', () => {
  assert.deepEqual(asArray([null], (x) => x.steps.a), []);
});
test('asObject returns {} for non-objects and arrays', () => {
  for (const bad of [[], 'x', 5, null, undefined]) assert.deepEqual(asObject(bad), {});
  assert.deepEqual(asObject({ a: 1 }), { a: 1 });
});
test('bad saved shapes: tasks, habits, videos, habitDone, top3', () => {
  assert.deepEqual(asArray([null], task), []);                 // tasks:[null]
  assert.deepEqual(asArray({}, task), []);                     // tasks:{}
  assert.deepEqual(asArray('x', (v) => isObj(v.steps)), []);   // videos:"x"
  const hd = { d1: 5, d2: ['a'] };                             // habitDone with a non-array day
  assert.deepEqual(Object.fromEntries(Object.entries(asObject(hd)).filter(([, v]) => Array.isArray(v))), { d2: ['a'] });
  assert.equal(isObj({ ids: 5 }) && Array.isArray({ ids: 5 }.ids), false); // top3.ids:5
});
