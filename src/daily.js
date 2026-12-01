import { load } from './store.js';

const EPOCH = Date.UTC(2020, 0, 1);

// Days since a fixed epoch, so consecutive days map to consecutive indexes.
function dayNumber(day) {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 86400000);
}

export function pick(list, day) {
  if (!list || list.length === 0) return null;
  const n = dayNumber(day);
  return list[((n % list.length) + list.length) % list.length];
}

function favorites() {
  const f = load('favorites', { verses: [], quotes: [] });
  return {
    verses: Array.isArray(f?.verses) ? f.verses : [],
    quotes: Array.isArray(f?.quotes) ? f.quotes : [],
  };
}

export function todayVerse(day, verses = []) {
  return pick([...verses, ...favorites().verses], day);
}

export function todayQuote(day, quotes = []) {
  return pick([...quotes, ...favorites().quotes], day);
}

export async function loadLists(fetchFn = fetch) {
  const get = async (url) => {
    try {
      const r = await fetchFn(url);
      if (!r.ok) return [];
      const j = await r.json();
      return Array.isArray(j) ? j : [];
    } catch {
      return [];
    }
  };
  const [verses, quotes] = await Promise.all([get('data/verses.json'), get('data/quotes.json')]);
  return { verses, quotes };
}
