import { streak } from '../dates.js';

export const shift = (key, delta) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
};
const dow = (key) => new Date(`${key}T00:00:00Z`).getUTCDay(); // 0 = Sunday
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const dayIndex = (key) => (dow(key) + 6) % 7; // Mon = 0 ... Sun = 6

// ---- workout plan: 7 strings, Mon..Sun ----
export function defaultPlan() {
  return ['Push day', 'Pull day', 'Legs', 'Rest', 'Upper body', 'Cardio', 'Rest'];
}

export function cleanPlan(v) {
  const base = defaultPlan();
  if (!Array.isArray(v)) return base;
  return base.map((d, i) => (typeof v[i] === 'string' ? v[i].trim().slice(0, 60) : d));
}

export const planFor = (plan, day) => cleanPlan(plan)[dayIndex(day)];

// ---- workout log: { 'YYYY-MM-DD': 'what you did' } ----
export function cleanLog(v) {
  const out = {};
  for (const [day, what] of Object.entries(obj(v))) if (DAY_KEY.test(day) && typeof what === 'string') out[day] = what;
  return out;
}

export function logEntries(log, n) {
  return Object.entries(cleanLog(log)).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, n).map(([day, what]) => ({ day, what }));
}

export const workoutStreak = (log, today) => streak(Object.keys(cleanLog(log)), today);

// ---- meals: { 'YYYY-MM-DD': [{ id, name, cal }] } ----
const validMeal = (m) => m && typeof m === 'object' && typeof m.id === 'string' && typeof m.name === 'string' && Number.isFinite(m.cal) && m.cal >= 0;

export function cleanMeals(v) {
  const out = {};
  for (const [day, list] of Object.entries(obj(v))) if (DAY_KEY.test(day) && Array.isArray(list)) out[day] = list.filter(validMeal);
  return out;
}

export const mealsOn = (meals, day) => cleanMeals(meals)[day] || [];
export const dayTotal = (meals, day) => mealsOn(meals, day).reduce((s, m) => s + m.cal, 0);

export function last7Totals(meals, today) {
  return Array.from({ length: 7 }, (_, i) => {
    const day = shift(today, i - 6);
    return { day, letter: 'SMTWTFS'[dow(day)], total: dayTotal(meals, day) };
  });
}

export function cleanCalGoal(v) {
  return Number.isFinite(v) && v > 0 && v <= 20000 ? Math.round(v) : null;
}

// Whole-number percent for the bar, capped at 100. No goal -> 0.
export function pct(total, goal) {
  const g = cleanCalGoal(goal);
  return g ? Math.min(100, Math.round((Math.max(0, total) / g) * 100)) : 0;
}

// Parse a calories field: whole number 0..20000, else null.
export function parseCal(text) {
  const t = String(text).trim();
  const n = Number(t);
  return t !== '' && Number.isInteger(n) && n >= 0 && n <= 20000 ? n : null;
}

// True while the workout schedule is still the built-in one.
export const isDefaultPlan = (v) => cleanPlan(v).every((d, i) => d === defaultPlan()[i]);
