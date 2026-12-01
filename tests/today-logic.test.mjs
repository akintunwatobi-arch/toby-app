import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickTop3, sortTasks, habitStreak, defaultHabits, openToday, summary } from '../src/tabs/today-logic.js';

test('pickTop3 caps at 3 and ignores unknown/duplicate ids', () => {
  assert.deepEqual(pickTop3(['a', 'b', 'c', 'd']), ['a', 'b', 'c']);
  assert.deepEqual(pickTop3(['a', 'a', 'b']), ['a', 'b']);
  assert.deepEqual(pickTop3([]), []);
});

test('sortTasks puts unchecked first, keeping order', () => {
  const t = [{ id: 1, done: true }, { id: 2, done: false }, { id: 3, done: true }, { id: 4, done: false }];
  assert.deepEqual(sortTasks(t).map((x) => x.id), [2, 4, 1, 3]);
});

test('habitStreak counts consecutive days for one habit', () => {
  const hd = { '2026-11-29': ['h1'], '2026-11-30': ['h1', 'h2'], '2026-12-01': ['h1'] };
  assert.equal(habitStreak('h1', hd, '2026-12-01'), 3);
  assert.equal(habitStreak('h2', hd, '2026-12-01'), 1);
  assert.equal(habitStreak('h2', hd, '2026-12-03'), 0);
  assert.equal(habitStreak('h2', hd, '2026-11-30'), 1);
  assert.equal(habitStreak('h1', {}, '2026-12-01'), 0);
});

test('defaultHabits has 3 morning and 2 evening', () => {
  const h = defaultHabits();
  assert.equal(h.filter((x) => x.when === 'morning').length, 3);
  assert.equal(h.filter((x) => x.when === 'evening').length, 2);
  assert.equal(new Set(h.map((x) => x.id)).size, 5);
});

test('openToday returns undone tasks for today only', () => {
  const t = [{ id: 1, done: false, day: 'd1' }, { id: 2, done: true, day: 'd1' }, { id: 3, done: false, day: 'd0' }];
  assert.deepEqual(openToday(t, 'd1').map((x) => x.id), [1]);
});

test('summary counts tasks, habits, mood', () => {
  const s = summary({
    tasks: [{ id: 1, done: true, day: 'd' }, { id: 2, done: false, day: 'd' }, { id: 3, done: true, day: 'x' }],
    habits: [{ id: 'h1' }, { id: 'h2' }], habitDone: { d: ['h1'] }, mood: { d: { score: 4 } }, day: 'd',
  });
  assert.deepEqual(s, { tasksDone: 1, tasksTotal: 2, habitsDone: 1, habitsTotal: 2, mood: 4 });
});
