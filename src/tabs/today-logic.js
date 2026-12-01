import { streak } from '../dates.js';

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
