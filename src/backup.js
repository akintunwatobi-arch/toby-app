import { keys, load, saveChecked } from './store.js';

// Every key the app saves, with the JSON type its value must have. Caches (weather, feedCache, watchlistCache) are left out.
const TYPES = {
  tasks: 'array', habits: 'array', videos: 'array', goals: 'array',
  top3: 'object', habitDone: 'object', mood: 'object', focus: 'object', money: 'object', reviews: 'object', favorites: 'object',
  newsTopic: 'string',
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

export function importAll(json) {
  let parsed;
  try { parsed = JSON.parse(json); } catch { return false; }
  if (!parsed || parsed.version !== 1 || typeOf(parsed.data) !== 'object') return false;
  const good = Object.entries(parsed.data).filter(([k, v]) => Object.hasOwn(TYPES, k) && typeOf(v) === TYPES[k]);
  let ok = true;
  for (const [k, v] of good) if (!saveChecked(k, v)) ok = false;
  return ok;
}
