import { keys, load, save } from './store.js';

export function exportAll() {
  const data = {};
  for (const k of keys()) data[k] = load(k, null);
  return JSON.stringify({ version: 1, exported: new Date().toISOString(), data });
}

export function importAll(json) {
  let parsed;
  try { parsed = JSON.parse(json); } catch { return false; }
  if (!parsed || parsed.version !== 1 || !parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) return false;
  for (const [k, v] of Object.entries(parsed.data)) if (k) save(k, v);
  return true;
}
