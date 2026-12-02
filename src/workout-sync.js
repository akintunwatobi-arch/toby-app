// Keeps the Today "Workout" habit and the Health workout log as one thing.
// The pure helpers return new objects; the wrappers at the bottom read and write storage.
import { load, save } from './store.js';
import { asArray, asObject, isObj } from './guards.js';
import { defaultHabits } from './tabs/today-logic.js';
import { cleanLog, cleanPlan, planFor } from './tabs/health-logic.js';

const validHabit = (x) => isObj(x) && typeof x.id === 'string' && typeof x.name === 'string';
const doneMap = (v) => Object.fromEntries(Object.entries(asObject(v)).filter(([, ids]) => Array.isArray(ids)));

// Id of the habit named "Workout" (case-insensitive), or null if renamed or deleted.
export function workoutHabitId(habits) {
  const h = asArray(habits, validHabit).find((x) => x.name.trim().toLowerCase() === 'workout');
  return h ? h.id : null;
}

// habitDone with the habit marked done (on) or not done (off) for the day. Same result if repeated.
export function setHabitDay(habitDone, id, day, on) {
  const out = doneMap(habitDone);
  const ids = (out[day] || []).filter((x) => x !== id);
  out[day] = on ? [...ids, id] : ids;
  return out;
}

// Workout log with the day logged (on) or removed (off). An existing entry keeps its text.
export function setLogDay(log, day, on, what = '') {
  const out = { ...cleanLog(log) };
  if (!on) delete out[day];
  else if (!(day in out)) out[day] = what;
  return out;
}

// Make both stores agree: any day in either one ends up in both. Returns { log, habitDone, changed }.
export function reconcile(log, habitDone, id) {
  const l = cleanLog(log);
  const hd = doneMap(habitDone);
  if (id === null) return { log: l, habitDone: hd, changed: false };
  let outLog = l;
  let outHd = hd;
  let changed = false;
  for (const day of Object.keys(l)) if (!(hd[day] || []).includes(id)) { outHd = setHabitDay(outHd, id, day, true); changed = true; }
  for (const day of Object.keys(hd)) if (hd[day].includes(id) && !(day in l)) { outLog = setLogDay(outLog, day, true); changed = true; }
  return { log: outLog, habitDone: outHd, changed };
}

// ---- storage wrappers ----
const habitId = () => { const raw = load('habits', null); return workoutHabitId(Array.isArray(raw) ? raw : defaultHabits()); };

// Bring old data in line. Call when Today or Health opens.
export function syncWorkout() {
  const r = reconcile(load('workoutLog', {}), load('habitDone', {}), habitId());
  if (r.changed) { save('workoutLog', r.log); save('habitDone', r.habitDone); }
}

// Health side: set today's workout done or not, and mirror it on the habit.
export function setWorkoutDone(day, on, what) {
  save('workoutLog', setLogDay(load('workoutLog', {}), day, on, what));
  const id = habitId();
  if (id !== null) save('habitDone', setHabitDay(load('habitDone', {}), id, day, on));
}

// Today side: the habit was toggled. If it is the Workout habit, mirror it on the log.
export function habitToggled(id, day, on) {
  if (id !== habitId()) return;
  const plan = cleanPlan(load('workoutPlan', null));
  save('workoutLog', setLogDay(load('workoutLog', {}), day, on, planFor(plan, day)));
}
