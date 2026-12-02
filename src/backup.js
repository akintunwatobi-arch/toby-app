import { keys, load, saveChecked } from './store.js';

// Every key the app saves, with the JSON type its value must have. Caches (weather, feedCache, watchlistCache) are left out.
const TYPES = {
  tasks: 'array', habits: 'array', videos: 'array', goals: 'array',
  top3: 'object', habitDone: 'object', mood: 'object', focus: 'object', money: 'object', reviews: 'object', favorites: 'object',
  newsTopic: 'string',
  workoutPlan: 'array', workoutLog: 'object', meals: 'object', calGoal: 'number',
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
