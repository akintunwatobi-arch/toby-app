import { load, save } from './store.js';

const URL_ = 'https://api.open-meteo.com/v1/forecast?latitude=39.7684&longitude=-86.1581'
  + '&current=temperature_2m,weather_code&hourly=precipitation_probability'
  + '&temperature_unit=fahrenheit&timezone=America%2FIndiana%2FIndianapolis&forecast_days=2';

const CODES = [
  [[0], 'Clear sky'], [[1], 'Mostly clear'], [[2], 'Partly cloudy'], [[3], 'Overcast'],
  [[45, 48], 'Foggy'], [[51, 53, 55, 56, 57], 'Drizzle'], [[61, 63, 65, 66, 67], 'Rain'],
  [[71, 73, 75, 77], 'Snow'], [[80, 81, 82], 'Rain showers'], [[85, 86], 'Snow showers'],
  [[95, 96, 99], 'Thunderstorms'],
];

function label(code) {
  const hit = CODES.find(([codes]) => codes.includes(code));
  return hit ? hit[1] : 'Unknown';
}

export function parseWeather(json) {
  const { current, hourly } = json;
  const start = Math.max(0, hourly.time.indexOf(`${current.time.slice(0, 13)}:00`));
  const next = hourly.precipitation_probability.slice(start, start + 6);
  return {
    tempF: Math.round(current.temperature_2m),
    summary: label(current.weather_code),
    rainSoon: next.some((p) => p >= 50),
  };
}

export async function fetchNow(fetchFn = fetch) {
  try {
    const r = await fetchFn(URL_);
    if (!r.ok) throw new Error('http ' + r.status);
    const w = parseWeather(await r.json());
    save('weather', w);
    return w;
  } catch {
    const old = load('weather', null);
    return old ? { ...old, stale: true } : null;
  }
}
