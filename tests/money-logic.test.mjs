import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney, parseAmount, goalPercent, formatChange, cleanMoney } from '../src/tabs/money-logic.js';

test('formatMoney is USD', () => {
  assert.equal(formatMoney(12500), '$12,500.00');
  assert.equal(formatMoney(0.5), '$0.50');
  assert.equal(formatMoney(null), '');
  assert.equal(formatMoney(NaN), '');
  assert.equal(formatMoney(Infinity), '');
});
test('parseAmount accepts commas and rejects junk', () => {
  assert.equal(parseAmount('12,500'), 12500);
  assert.equal(parseAmount(' $1,250.50 '), 1250.5);
  assert.equal(parseAmount('0'), 0);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount('-5'), null);
  assert.equal(parseAmount('1e999'), null);
  assert.equal(parseAmount('12 34'), null);
});
test('goalPercent caps 0-100', () => {
  assert.equal(goalPercent(50, 200), 25);
  assert.equal(goalPercent(300, 200), 100);
  assert.equal(goalPercent(0, 200), 0);
  assert.equal(goalPercent(10, 0), 0);
  assert.equal(goalPercent(-5, 100), 0);
  assert.equal(goalPercent('x', 100), 0);
});
test('formatChange has text sign', () => {
  assert.equal(formatChange(1.234), '▲ +1.23%');
  assert.equal(formatChange(-0.5), '▼ -0.50%');
  assert.equal(formatChange(0), '0.00%');
  assert.equal(formatChange(undefined), '');
});
test('cleanMoney guards stored data', () => {
  assert.deepEqual(cleanMoney(null), { netWorth: null, goal: null });
  assert.deepEqual(cleanMoney({ netWorth: 'x', goal: { name: 'Car', target: 100, saved: 'q' } }), { netWorth: null, goal: { name: 'Car', target: 100, saved: 0 } });
  assert.deepEqual(cleanMoney({ netWorth: 5, goal: 7 }), { netWorth: 5, goal: null });
});
