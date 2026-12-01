import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseWeather, fetchNow } from '../src/weather.js';
import { load, save } from '../src/store.js';

function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}
let original;
beforeEach(() => {
  original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: makeStorage(), configurable: true, writable: true });
});
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original);
  else delete globalThis.localStorage;
});

// Open-Meteo shape, current hour is 2026-12-01T10:00
function sample(probs, code = 3, temp = 41.6) {
  const time = Array.from({ length: 24 }, (_, h) => `2026-12-01T${String(h).padStart(2, '0')}:00`);
  const precipitation_probability = Array.from({ length: 24 }, (_, h) => probs[h] ?? 0);
  return {
    current: { time: '2026-12-01T10:00', temperature_2m: temp, weather_code: code },
    hourly: { time, precipitation_probability },
  };
}

test('parseWeather returns rounded tempF, summary, rainSoon false', () => {
  const w = parseWeather(sample({ 20: 90 }));
  assert.equal(w.tempF, 42);
  assert.equal(w.summary, 'Overcast');
  assert.equal(w.rainSoon, false);
});

test('parseWeather rainSoon true when one of the 6 hours from now >= 50', () => {
  assert.equal(parseWeather(sample({ 15: 50 }, 61)).rainSoon, true);
  assert.equal(parseWeather(sample({ 16: 80 })).rainSoon, false);
  assert.equal(parseWeather(sample({ 10: 50 })).rainSoon, true);
});

test('parseWeather summary for unknown code', () => {
  assert.equal(parseWeather(sample({}, 999)).summary, 'Unknown');
});

test('fetchNow success parses and saves', async () => {
  const f = async () => ({ ok: true, json: async () => sample({}, 0) });
  const w = await fetchNow(f);
  assert.equal(w.summary, 'Clear sky');
  assert.deepEqual(load('weather', null), w);
});

test('fetchNow failure returns saved copy with stale:true', async () => {
  save('weather', { tempF: 30, summary: 'Clear sky', rainSoon: false });
  const w = await fetchNow(async () => { throw new Error('offline'); });
  assert.deepEqual(w, { tempF: 30, summary: 'Clear sky', rainSoon: false, stale: true });
});

test('fetchNow bad http status with nothing saved returns null', async () => {
  assert.equal(await fetchNow(async () => ({ ok: false })), null);
  assert.equal(await fetchNow(async () => { throw new Error('x'); }), null);
});
