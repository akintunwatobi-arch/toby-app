import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickTop3, sortTasks, habitStreak, defaultHabits, openToday, summary, nextUp, weekDots, sparkPoints, workoutTrend, calLeft, moneyLeft } from '../src/tabs/today-logic.js';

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

import { dayChanged, focusLeft, dropTaskFromTop3, dropHabitFromDone } from '../src/tabs/today-logic.js';

test('dayChanged detects midnight rollover', () => {
  assert.equal(dayChanged('2026-12-01', '2026-12-01'), false);
  assert.equal(dayChanged('2026-12-01', '2026-12-02'), true);
});

test('focusLeft: running timer keeps counting from persisted endAt after re-render', () => {
  const full = 1500000;
  assert.equal(focusLeft({ endAt: 10000 }, 4000, full), 6000);
  assert.equal(focusLeft({ endAt: 10000 }, 12000, full), 0);
  assert.equal(focusLeft({ left: 5000 }, 99999, full), 5000);
  assert.equal(focusLeft({}, 1, full), full);
});

test('deleting a task removes its id from top3', () => {
  assert.deepEqual(dropTaskFromTop3({ day: 'd', ids: ['a', 'b'] }, 'a'), { day: 'd', ids: ['b'] });
  assert.equal(dropTaskFromTop3(null, 'a'), null);
});

test('deleting a habit removes its id from every habitDone day', () => {
  assert.deepEqual(dropHabitFromDone({ d1: ['h1', 'h2'], d2: ['h1'] }, 'h1'), { d1: ['h2'], d2: [] });
});

test('nextUp prefers the first unfinished top-3 task, then open tasks, then all clear', () => {
  const tasks = [{ id: 'a', text: 'A', done: true, day: 'd' }, { id: 'b', text: 'B', done: false, day: 'd' }, { id: 'c', text: 'C', done: false, day: 'x' }];
  assert.deepEqual(nextUp({ tasks, top3: { day: 'd', ids: ['a', 'b'] }, day: 'd' }), { text: 'B', sub: 'Top task of 2 for today' });
  assert.equal(nextUp({ tasks, top3: null, day: 'd' }).text, 'B');
  assert.equal(nextUp({ tasks, top3: null, day: 'zz' }).text, 'B');
  assert.equal(nextUp({ tasks: [], top3: null, day: 'd' }).text, 'All clear');
});

test('weekDots lists Mon..Sun and marks workout days and today', () => {
  const w = weekDots({ today: '2026-12-02', workoutLog: { '2026-11-30': 'Push', '2026-12-02': 'Legs', '2026-12-09': 'next week' } });
  assert.deepEqual(w.map((d) => d.date), [30, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(w.map((d) => d.workout), [true, false, true, false, false, false, false]);
  assert.equal(w.find((d) => d.isToday).label, 'Wed');
  assert.equal(weekDots({ today: '2026-12-06', workoutLog: {} })[6].isToday, true);
});

test('sparkPoints scales values into the box and handles flat/empty input', () => {
  assert.equal(sparkPoints([]), '');
  assert.equal(sparkPoints([0, 1], 100, 22), '0,20 100,4');
  assert.equal(sparkPoints([2, 2, 2], 100, 22).split(' ').length, 3);
});

test('workoutTrend is a running total over the last n days', () => {
  assert.deepEqual(workoutTrend({ '2026-12-01': '', '2026-12-02': '' }, '2026-12-02', 4), [0, 0, 1, 2]);
});

test('calLeft returns null without a target and clamps left/over', () => {
  assert.equal(calLeft(null, 100), null);
  assert.deepEqual(calLeft(2000, 500), { left: 1500, over: 0, pct: 25 });
  assert.deepEqual(calLeft(2000, 2300), { left: 0, over: 300, pct: 100 });
});

test('moneyLeft subtracts planned meal cost from the budget, null without a budget', () => {
  const lib = [{ id: 'm1', name: 'M', slot: 'lunch', kcal: 500, protein_g: 30, est_cost_usd: 4, ingredients: [] }];
  const plan = { '2026-12-02': [{ id: 'm1', size: 1 }, { id: 'm1', size: 1.5 }], '2026-12-20': [{ id: 'm1', size: 1 }] };
  const r = moneyLeft({ budget: 50, plan, lib, over: {}, days: ['2026-12-02', '2026-12-03'] });
  assert.equal(r.spent, 10);
  assert.equal(r.left, 40);
  assert.equal(moneyLeft({ budget: null, plan, lib, over: {}, days: ['2026-12-02'] }), null);
});
