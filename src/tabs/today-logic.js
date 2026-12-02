import { streak } from '../dates.js';
import { shift, dayIndex, cleanLog } from './health-logic.js';
import { planTotals, budgetStatus } from './meals-logic.js';

export function pickTop3(ids) {
  return [...new Set(ids)].slice(0, 3);
}

export function sortTasks(tasks) {
  return [...tasks.filter((t) => !t.done), ...tasks.filter((t) => t.done)];
}

export function openToday(tasks, day) {
  return tasks.filter((t) => !t.done && t.day === day);
}

export function defaultHabits() {
  const m = ['Pray / read verse', 'Workout', 'Plan the day'];
  const e = ['Review the day', 'Plan tomorrow'];
  return [
    ...m.map((name, i) => ({ id: `m${i + 1}`, name, when: 'morning' })),
    ...e.map((name, i) => ({ id: `e${i + 1}`, name, when: 'evening' })),
  ];
}

export function habitStreak(id, habitDone, today) {
  const days = Object.keys(habitDone).filter((d) => (habitDone[d] || []).includes(id));
  return streak(days, today);
}

export function summary({ tasks, habits, habitDone, mood, day }) {
  const todays = tasks.filter((t) => t.day === day);
  return {
    tasksDone: todays.filter((t) => t.done).length,
    tasksTotal: todays.length,
    habitsDone: habits.filter((h) => (habitDone[day] || []).includes(h.id)).length,
    habitsTotal: habits.length,
    mood: mood[day]?.score ?? null,
  };
}

export function dayChanged(lastDay, nowDay) {
  return lastDay !== nowDay;
}

// Focus timer state: {endAt} while running (ms epoch), {left} while paused.
export function focusLeft(st, now, full) {
  if (st.endAt) return Math.max(0, st.endAt - now);
  return st.left ?? full;
}

export function dropTaskFromTop3(top3, id) {
  return top3 ? { ...top3, ids: top3.ids.filter((x) => x !== id) } : top3;
}

export function dropHabitFromDone(habitDone, id) {
  const out = {};
  for (const [day, ids] of Object.entries(habitDone)) out[day] = ids.filter((x) => x !== id);
  return out;
}

// ---- redesign helpers: hero, week strip, stat tiles ----

// What the hero card shows: first unfinished top-3 task, else first open task for today, else any open task.
export function nextUp({ tasks, top3, day }) {
  const pinned = top3 && top3.day === day ? top3.ids : [];
  const byId = pinned.map((id) => tasks.find((t) => t.id === id)).filter(Boolean);
  const first = byId.find((t) => !t.done);
  if (first) return { text: first.text, sub: `Top task of ${byId.length} for today` };
  const open = openToday(tasks, day)[0] || tasks.find((t) => !t.done);
  if (open) return { text: open.text, sub: 'Next open task' };
  return { text: 'All clear', sub: 'Nothing open. Add a task or plan your day.' };
}

// Mon..Sun of the week holding `today`. workout = a workout is logged that day.
// No white "posted" dot: videos only store a done flag, not the day it was posted.
export function weekDots({ today, workoutLog }) {
  const log = cleanLog(workoutLog);
  const monday = shift(today, -dayIndex(today));
  return Array.from({ length: 7 }, (_, i) => {
    const day = shift(monday, i);
    return { day, label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i], date: Number(day.slice(8)), isToday: day === today, workout: day in log };
  });
}

// "0,18 20,14 ..." for an SVG polyline. Larger value = higher on the chart.
export function sparkPoints(values, w = 100, h = 22) {
  if (!values.length) return '';
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  return values.map((v, i) => `${values.length === 1 ? 0 : Math.round((i / (values.length - 1)) * w)},${Math.round((h - 3) - ((v - min) / span) * (h - 6)) + 1}`).join(' ');
}

// Number of workouts logged in each of the last n days up to today, running total (for the streak tile line).
export function workoutTrend(workoutLog, today, n = 7) {
  const log = cleanLog(workoutLog);
  let total = 0;
  return Array.from({ length: n }, (_, i) => { total += shift(today, i - (n - 1)) in log ? 1 : 0; return total; });
}

// Calories tile: null when there is no daily target (show "Set goal").
export function calLeft(targetKcal, eaten) {
  if (!Number.isFinite(targetKcal) || targetKcal <= 0) return null;
  const e = Math.max(0, eaten || 0);
  return { left: Math.max(0, targetKcal - e), over: Math.max(0, e - targetKcal), pct: Math.min(100, Math.round((e / targetKcal) * 100)) };
}

// Money tile: weekly budget minus the planned meals in `days`. null when no budget is set.
export function moneyLeft({ budget, plan, lib, over, days }) {
  const spent = days.reduce((a, d) => a + (plan[d] ? planTotals(plan[d], lib, over).cost : 0), 0);
  const st = budgetStatus(spent, budget);
  return st.budget === null ? null : st;
}
