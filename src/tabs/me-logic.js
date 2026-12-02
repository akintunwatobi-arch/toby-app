const shift = (key, delta) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
};
const dow = (key) => new Date(`${key}T00:00:00Z`).getUTCDay(); // 0 = Sunday
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const str = (v) => (typeof v === 'string' ? v : '');

export const isSunday = (key) => dow(key) === 0;
export const weekKey = (key) => shift(key, -((dow(key) + 6) % 7));

export function last7(mood, today) {
  const m = obj(mood);
  return Array.from({ length: 7 }, (_, i) => {
    const day = shift(today, i - 6);
    const s = obj(m[day]).score;
    return { day, letter: 'SMTWTFS'[dow(day)], score: Number.isInteger(s) && s >= 1 && s <= 5 ? s : null };
  });
}

export function journalEntries(mood, today, n) {
  const m = obj(mood);
  const out = [];
  for (let i = 0; i < n; i++) {
    const day = shift(today, -i);
    const note = str(obj(m[day]).note).trim();
    if (note) out.push({ day, note });
  }
  return out;
}

export function cleanReview(r) {
  const o = obj(r);
  const n = Array.isArray(o.next3) ? o.next3 : [];
  return { wins: str(o.wins), lessons: str(o.lessons), next3: [0, 1, 2].map((i) => str(n[i])) };
}

export function recentReviews(reviews, n) {
  const r = obj(reviews);
  return Object.keys(r)
    .filter((k) => /^\d{4}-\d\d-\d\d$/.test(k) && r[k] && typeof r[k] === 'object')
    .sort()
    .reverse()
    .slice(0, n)
    .map((week) => ({ week, ...cleanReview(r[week]) }));
}

export function cleanGoals(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((g) => g && typeof g === 'object' && typeof g.id === 'string' && typeof g.text === 'string')
    .map((g) => ({ id: g.id, text: g.text, done: !!g.done }));
}

export function cleanFavorites(f) {
  const o = obj(f);
  const ok = (a, ...fields) => (Array.isArray(a) ? a.filter((x) => x && typeof x === 'object' && fields.every((k) => typeof x[k] === 'string')) : []);
  return { verses: ok(o.verses, 'ref', 'text'), quotes: ok(o.quotes, 'text', 'author') };
}
