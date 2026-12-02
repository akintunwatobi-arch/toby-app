import { keys, load, save, saveChecked } from './store.js';
import { cleanEvent } from './tabs/calendar-logic.js';

// Every key the app saves, with the JSON type its value must have. Caches (weather, feedCache, watchlistCache) are left out.
const TYPES = {
  tasks: 'array', habits: 'array', videos: 'array', goals: 'array',
  top3: 'object', habitDone: 'object', mood: 'object', focus: 'object', money: 'object', reviews: 'object', favorites: 'object',
  newsTopic: 'string',
  workoutPlan: 'array', workoutLog: 'object', meals: 'object', calGoal: 'number',
  profile: 'object', goal: 'string', weeklyBudget: 'number', mealPlan: 'object', mealCostOverrides: 'object', priceOverrides: 'object', groceryExcluded: 'array',
  ideas: 'array', events: 'array', lastBackupAt: 'string', firstUsedAt: 'string',
};
const typeOf = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);

export function exportAll() {
  const data = {};
  for (const k of keys()) {
    if (!(k in TYPES)) continue;
    const v = load(k, null);
    if (typeOf(v) === TYPES[k]) data[k] = v;
  }
  return JSON.stringify({ version: 1, exported: new Date().toISOString(), data });
}

// Returns { valid, ok, written, failed }. valid=false means not a Toby backup (nothing written).
export function importAll(json) {
  const bad = { valid: false, ok: false, written: 0, failed: 0 };
  let parsed;
  try { parsed = JSON.parse(json); } catch { return bad; }
  if (!parsed || parsed.version !== 1 || typeOf(parsed.data) !== 'object') return bad;
  const good = Object.entries(parsed.data).filter(([k, v]) => Object.prototype.hasOwnProperty.call(TYPES, k) && typeOf(v) === TYPES[k]);
  // Drop malformed calendar events so a bad file can't break the Calendar tab.
  for (const g of good) if (g[0] === 'events') g[1] = g[1].map(cleanEvent).filter(Boolean);
  let written = 0;
  for (const [k, v] of good) if (saveChecked(k, v)) written++;
  const failed = good.length - written;
  return { valid: true, ok: written > 0 && failed === 0, written, failed };
}

export function restoreMessage(r) {
  if (!r.valid) return "That file isn't a Toby backup";
  if (r.failed > 0) return "Couldn't save everything. Some data may not be restored.";
  if (r.written === 0) return 'That backup has no data I can restore';
  return 'Restored';
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function markBackup(now = new Date()) { save('lastBackupAt', now.toISOString()); }

const DAY_MS = 24 * 60 * 60 * 1000;
const some = (v, f) => Object.values(v && typeof v === 'object' && !Array.isArray(v) ? v : {}).some(f);
const filled = (v) => Array.isArray(v) && v.length > 0;

// Record the first time the app was opened. Keeps a valid existing value.
export function markFirstUse(now = new Date()) {
  if (Number.isNaN(Date.parse(load('firstUsedAt', null)))) save('firstUsedAt', now.toISOString());
}

// Everything backupDue needs, read from storage.
export function backupData() {
  const d = {};
  for (const k of ['firstUsedAt', 'tasks', 'habitDone', 'videos', 'ideas', 'mood', 'workoutLog', 'meals']) d[k] = load(k, null);
  return d;
}

// "Real data": used for 3+ days, or at least one task, habit tick, video, idea, journal note, workout or meal.
export function hasRealData(d, now = new Date()) {
  d = d && typeof d === 'object' ? d : {};
  const t = typeof d.firstUsedAt === 'string' ? Date.parse(d.firstUsedAt) : NaN;
  if (!Number.isNaN(t) && now.getTime() - t >= 3 * DAY_MS) return true;
  return filled(d.tasks) || filled(d.videos) || filled(d.ideas)
    || some(d.habitDone, filled)
    || some(d.mood, (m) => m && typeof m.note === 'string' && m.note.trim() !== '')
    || some(d.workoutLog, (w) => typeof w === 'string')
    || some(d.meals, filled);
}

// True only when there is real data worth saving AND no valid backup in the last 7 days. A backup time in the future is treated as fresh.
export function backupDue(last, now = new Date(), data = {}) {
  if (!hasRealData(data, now)) return false;
  const t = typeof last === 'string' ? Date.parse(last) : NaN;
  return Number.isNaN(t) || now.getTime() - t > WEEK_MS;
}
