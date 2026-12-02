import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workoutHabitId, setHabitDay, setLogDay, reconcile } from '../src/workout-sync.js';
import { isDefaultPlan, defaultPlan, workoutStreak } from '../src/tabs/health-logic.js';
import { habitStreak, defaultHabits } from '../src/tabs/today-logic.js';

const D = '2026-12-01';

test('workoutHabitId matches name case-insensitively, null if absent or junk', () => {
  assert.equal(workoutHabitId(defaultHabits()), 'm2');
  assert.equal(workoutHabitId([{ id: 'x', name: '  WORKOUT ' }]), 'x');
  assert.equal(workoutHabitId([{ id: 'x', name: 'Workouts' }, { id: 'y', name: 'Run' }]), null);
  assert.equal(workoutHabitId([]), null);
  assert.equal(workoutHabitId(null), null);
  assert.equal(workoutHabitId([null, 5, { id: 1, name: 'Workout' }]), null);
});
test('setHabitDay ticks, unticks, idempotent, keeps other habits', () => {
  const a = setHabitDay({ [D]: ['m1'] }, 'm2', D, true);
  assert.deepEqual(a[D], ['m1', 'm2']);
  assert.deepEqual(setHabitDay(a, 'm2', D, true), a);
  assert.deepEqual(setHabitDay(a, 'm2', D, false)[D], ['m1']);
  assert.deepEqual(setHabitDay(setHabitDay(a, 'm2', D, false), 'm2', D, false)[D], ['m1']);
  assert.deepEqual(setHabitDay(null, 'm2', D, true), { [D]: ['m2'] });
  assert.deepEqual(setHabitDay({ bad: 5 }, 'm2', D, true), { [D]: ['m2'] });
});
test('setLogDay logs, removes, idempotent, keeps existing text', () => {
  assert.deepEqual(setLogDay({}, D, true, 'Push day'), { [D]: 'Push day' });
  assert.deepEqual(setLogDay({ [D]: 'Custom' }, D, true, 'Push day'), { [D]: 'Custom' });
  assert.deepEqual(setLogDay({ [D]: 'Custom' }, D, false), {});
  assert.deepEqual(setLogDay({}, D, false), {});
  assert.deepEqual(setLogDay(null, D, true), { [D]: '' });
});
test('reconcile fills both ways, is idempotent, no habit means no change', () => {
  const r = reconcile({ '2026-11-30': 'Legs' }, { [D]: ['m2'], '2026-11-29': ['m1'] }, 'm2');
  assert.equal(r.changed, true);
  assert.deepEqual(Object.keys(r.log).sort(), ['2026-11-30', D]);
  assert.deepEqual(r.habitDone['2026-11-30'], ['m2']);
  assert.deepEqual(r.habitDone['2026-11-29'], ['m1']);
  assert.equal(reconcile(r.log, r.habitDone, 'm2').changed, false);
  const none = reconcile({ [D]: 'x' }, {}, null);
  assert.equal(none.changed, false);
  assert.deepEqual(none.habitDone, {});
});
test('streaks agree after a tick from either side and after reconcile', () => {
  let log = { '2026-11-29': 'a', '2026-11-30': 'b' };
  let hd = {};
  ({ log, habitDone: hd } = reconcile(log, hd, 'm2'));
  log = setLogDay(log, D, true, 'c');
  hd = setHabitDay(hd, 'm2', D, true);
  assert.equal(workoutStreak(log, D), 3);
  assert.equal(habitStreak('m2', hd, D), 3);
  log = setLogDay(log, D, false); hd = setHabitDay(hd, 'm2', D, false);
  assert.equal(workoutStreak(log, D), habitStreak('m2', hd, D));
});
test('isDefaultPlan', () => {
  assert.equal(isDefaultPlan(null), true);
  assert.equal(isDefaultPlan(defaultPlan()), true);
  assert.equal(isDefaultPlan(['Push day', 'Pull day', 'Legs', 'Yoga', 'Upper body', 'Cardio', 'Rest']), false);
  assert.equal(isDefaultPlan('junk'), true);
});
