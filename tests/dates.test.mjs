import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, greeting, streak } from '../src/dates.js';

// Indianapolis is UTC-5 in December (EST), so 13:00Z is 08:00 local.

test('greeting at 08:00 Indianapolis is morning', () => {
  assert.equal(greeting(new Date('2026-12-01T13:00:00Z')), 'Good morning, Toby');
});

test('greeting at 13:00 Indianapolis is afternoon', () => {
  assert.equal(greeting(new Date('2026-12-01T18:00:00Z')), 'Good afternoon, Toby');
});

test('greeting at 20:00 Indianapolis is evening', () => {
  assert.equal(greeting(new Date('2026-12-02T01:00:00Z')), 'Good evening, Toby');
});

test('dayKey uses Indianapolis date, not UTC, near midnight', () => {
  // 03:30Z Dec 2 is 22:30 Dec 1 in Indianapolis.
  assert.equal(dayKey(new Date('2026-12-02T03:30:00Z')), '2026-12-01');
});

test('dayKey returns YYYY-MM-DD for a midday instant', () => {
  assert.equal(dayKey(new Date('2026-12-01T17:00:00Z')), '2026-12-01');
});

test('streak counts consecutive days ending today', () => {
  assert.equal(streak(['2026-11-29', '2026-11-30', '2026-12-01'], '2026-12-01'), 3);
});

test('streak ending yesterday counts when today is not done yet', () => {
  assert.equal(streak(['2026-11-29', '2026-11-30'], '2026-12-01'), 2);
});

test('streak is 0 when the last done day is two days ago', () => {
  assert.equal(streak(['2026-11-28'], '2026-12-01'), 0);
});

test('streak crosses the Nov 30 to Dec 1 month boundary', () => {
  assert.equal(streak(['2026-11-30', '2026-12-01'], '2026-12-01'), 2);
});

test('streak crosses a year boundary', () => {
  assert.equal(streak(['2026-12-31', '2027-01-01'], '2027-01-01'), 2);
});

test('streak stops at a gap', () => {
  assert.equal(streak(['2026-11-27', '2026-11-29', '2026-11-30', '2026-12-01'], '2026-12-01'), 3);
});

test('streak handles leap day', () => {
  assert.equal(streak(['2028-02-28', '2028-02-29', '2028-03-01'], '2028-03-01'), 3);
});

test('streak of empty list is 0', () => {
  assert.equal(streak([], '2026-12-01'), 0);
});
