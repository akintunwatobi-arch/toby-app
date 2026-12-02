import { cleanCalGoal, mealsOn } from './health-logic.js';
import { isObj, asArray } from '../guards.js';
import { priceKey, unitFactor, packsFor } from './prices-logic.js';

export const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
export const SIZES = [1, 1.5];
export const GOALS = {
  lean: { label: 'Get lean', mult: 0.8, protein: 1.0 },
  moderate: { label: 'Moderate', mult: 1.0, protein: 0.8 },
  bulk: { label: 'Bulking', mult: 1.1, protein: 0.9 },
};
export const ACTIVITY = {
  sedentary: { label: 'Sedentary', factor: 1.2 },
  light: { label: 'Light', factor: 1.375 },
  moderate: { label: 'Moderate', factor: 1.55 },
  very: { label: 'Very active', factor: 1.725 },
};
export const FLOOR = { male: 1500, female: 1200 };
export const TOLERANCE = 0.07;
export const PROTEIN_SHARE = 0.85;

const round10 = (n) => Math.round(n / 10) * 10;
const round2 = (n) => Math.round(n * 100) / 100;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const num = (v) => typeof v === 'number' && Number.isFinite(v);

// ---- profile ----
const FIELDS = [
  ['age', 'Age', 16, 90, true],
  ['ft', 'Height feet', 4, 7, true],
  ['inch', 'Height inches', 0, 11, true],
  ['lb', 'Weight (lb)', 80, 600, false],
];

export function cleanProfile(v) {
  if (!isObj(v)) return null;
  for (const [k, , lo, hi, int] of FIELDS) if (!num(v[k]) || v[k] < lo || v[k] > hi || (int && !Number.isInteger(v[k]))) return null;
  if (v.sex !== 'male' && v.sex !== 'female') return null;
  if (!Object.prototype.hasOwnProperty.call(ACTIVITY, v.activity)) return null;
  return { age: v.age, sex: v.sex, ft: v.ft, inch: v.inch, lb: Math.round(v.lb * 10) / 10, activity: v.activity };
}

// Form text in, { profile } or { error } out.
export function parseProfile(f) {
  const raw = {};
  for (const [k, label, lo, hi, int] of FIELDS) {
    const t = String(f[k] ?? '').trim();
    const n = Number(t);
    if (t === '' || !Number.isFinite(n) || n < lo || n > hi || (int && !Number.isInteger(n))) {
      return { error: `${label}: enter ${int ? 'a whole number' : 'a number'} from ${lo} to ${hi}` };
    }
    raw[k] = n;
  }
  if (f.sex !== 'male' && f.sex !== 'female') return { error: 'Pick male or female' };
  if (!Object.prototype.hasOwnProperty.call(ACTIVITY, f.activity)) return { error: 'Pick an activity level' };
  const profile = cleanProfile({ ...raw, sex: f.sex, activity: f.activity });
  return profile ? { profile } : { error: 'Check the numbers and try again' };
}

// ---- targets ----
export const cleanGoal = (v) => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(GOALS, v) ? v : null);

export function bmr(p) {
  const kg = p.lb * 0.45359237;
  const cm = (p.ft * 12 + p.inch) * 2.54;
  return 10 * kg + 6.25 * cm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
}

export const maintenance = (p) => bmr(p) * ACTIVITY[p.activity].factor;

export function targets(p, goal) {
  const g = GOALS[cleanGoal(goal) || 'moderate'];
  const maint = maintenance(p);
  const raw = round10(maint * g.mult);
  const floor = FLOOR[p.sex];
  const kcal = Math.max(raw, floor);
  const protein = Math.round(p.lb * g.protein);
  const fat = Math.round((kcal * 0.25) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { maintenance: round10(maint), kcal, protein, carbs, fat, floorApplied: raw < floor };
}

// The daily target the app uses. A saved profile wins; the old manual calorie goal is only a fallback.
export function resolveTarget({ profile, goal, calGoal }) {
  const p = cleanProfile(profile);
  if (p) return { ...targets(p, goal), source: 'profile' };
  const legacy = cleanCalGoal(calGoal);
  return legacy ? { kcal: legacy, protein: null, carbs: null, fat: null, maintenance: null, floorApplied: false, source: 'legacy' } : null;
}

// ---- money ----
export function cleanBudget(v) { return num(v) && v > 0 && v <= 10000 ? round2(v) : null; }

// '$12.50' -> 12.5; null when blank or not a sensible amount (0 to 10000, up to 2 decimals).
export function parseMoney(text) {
  const t = String(text).trim().replace(/^\$/, '');
  return /^\d{1,5}(\.\d{1,2})?$/.test(t) && Number(t) <= 10000 ? Number(t) : null;
}

export function cleanOverrides(v) {
  const out = {};
  for (const [id, c] of Object.entries(isObj(v) ? v : {})) if (num(c) && c >= 0 && c <= 500) out[id] = round2(c);
  return out;
}

export function budgetStatus(spent, budget) {
  const b = cleanBudget(budget);
  const s = round2(spent);
  if (b === null) return { spent: s, budget: null, left: null, over: 0, pct: 0 };
  const left = round2(b - s);
  return { spent: s, budget: b, left: Math.max(0, left), over: Math.max(0, -left), pct: Math.min(100, Math.round((s / b) * 100)) };
}

// ---- meal library ----
const cleanIngredients = (v) => asArray(v, (i) => Array.isArray(i) && typeof i[0] === 'string' && num(i[1]) && i[1] > 0 && typeof i[2] === 'string');

export function cleanLibrary(v) {
  const seen = new Set();
  return asArray(v, (m) => isObj(m) && typeof m.id === 'string' && typeof m.name === 'string' && SLOTS.includes(m.slot)
    && num(m.kcal) && m.kcal > 0 && num(m.protein_g) && m.protein_g >= 0 && num(m.est_cost_usd) && m.est_cost_usd >= 0
    && !seen.has(m.id) && seen.add(m.id))
    .map((m) => ({ id: m.id, name: m.name, slot: m.slot, kcal: m.kcal, protein_g: m.protein_g, est_cost_usd: m.est_cost_usd, ingredients: cleanIngredients(m.ingredients) }));
}

export const mealCost = (m, overrides) => (num(overrides?.[m.id]) ? overrides[m.id] : m.est_cost_usd);

// ---- plans: { 'YYYY-MM-DD': [{ id, size }] } ----
export function cleanMealPlan(v) {
  const out = {};
  for (const [day, items] of Object.entries(isObj(v) ? v : {})) {
    if (!DAY_KEY.test(day)) continue;
    const list = asArray(items, (i) => isObj(i) && typeof i.id === 'string' && SIZES.includes(i.size)).map((i) => ({ id: i.id, size: i.size }));
    if (list.length) out[day] = list;
  }
  return out;
}

// Drop plans older than keepFrom (a day key), so storage doesn't grow forever.
export function prunePlan(plan, keepFrom) {
  return Object.fromEntries(Object.entries(cleanMealPlan(plan)).filter(([d]) => d >= keepFrom));
}

// Items -> lines with scaled numbers, plus totals. Ids missing from the library are skipped.
export function planTotals(items, library, overrides = {}) {
  const byId = new Map(library.map((m) => [m.id, m]));
  const lines = asArray(items).map((i) => ({ m: byId.get(i?.id), size: i?.size })).filter((l) => l.m && SIZES.includes(l.size))
    .map(({ m, size }) => ({ meal: m, size, kcal: Math.round(m.kcal * size), protein: Math.round(m.protein_g * size), cost: round2(mealCost(m, overrides) * size) }));
  return {
    lines,
    kcal: lines.reduce((s, l) => s + l.kcal, 0),
    protein: lines.reduce((s, l) => s + l.protein, 0),
    cost: round2(lines.reduce((s, l) => s + l.cost, 0)),
  };
}

// How a plan measures up: calories inside the band, protein at 85%+, and how far over budget it is.
export function judge(totals, target, dailyBudget = null) {
  const b = cleanBudget(dailyBudget);
  return {
    calOk: Math.abs(totals.kcal - target.kcal) <= target.kcal * TOLERANCE + 1e-9,
    proteinOk: !target.protein || totals.protein >= target.protein * PROTEIN_SHARE,
    over: b === null ? 0 : Math.max(0, round2(totals.cost - b)),
  };
}

// ---- planner ----
export function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const options = (library, overrides, slot) => library.filter((m) => m.slot === slot).flatMap((m) => SIZES.map((size) => ({
  id: m.id, size, kcal: Math.round(m.kcal * size), protein: Math.round(m.protein_g * size), cost: mealCost(m, overrides) * size,
})));

// One snack, or two different snacks.
function snackCombos(opts) {
  const out = opts.map((o) => ({ list: [o], kcal: o.kcal, protein: o.protein, cost: o.cost }));
  for (let i = 0; i < opts.length; i++) for (let j = i + 1; j < opts.length; j++) {
    if (opts[i].id !== opts[j].id) out.push({ list: [opts[i], opts[j]], kcal: opts[i].kcal + opts[j].kcal, protein: opts[i].protein + opts[j].protein, cost: opts[i].cost + opts[j].cost });
  }
  return out;
}

// Lower score is better. 0-1e6: all goals met. Then protein short, then over budget (cheapest), then calories off.
function score(t, kcal, protein, cost, budget) {
  const diff = Math.abs(kcal - t.kcal);
  if (diff > t.kcal * TOLERANCE) return 3e6 + diff;
  if (budget !== null && cost > budget + 1e-9) return 2e6 + cost * 100;
  if (t.protein && protein < t.protein * PROTEIN_SHARE) return 1e6 + (t.protein - protein);
  return 0;
}

function search(pools, combos, t, budget, rnd, attempts) {
  let best = null;
  const pick = (arr, cheap) => {
    const pool = cheap ? arr.slice(0, Math.max(2, Math.ceil(arr.length * 0.4))) : arr;
    return pool[Math.floor(rnd() * pool.length)];
  };
  for (let a = 0; a < attempts && !(best && best.score === 0); a++) {
    const cheap = budget !== null && a % 2 === 1;
    const [b, l, d] = [pick(pools.breakfast, cheap), pick(pools.lunch, cheap), pick(pools.dinner, cheap)];
    const off = Math.floor(rnd() * combos.length);
    for (let k = 0; k < combos.length; k++) {
      const c = combos[(k + off) % combos.length];
      const kcal = b.kcal + l.kcal + d.kcal + c.kcal;
      const protein = b.protein + l.protein + d.protein + c.protein;
      const cost = b.cost + l.cost + d.cost + c.cost;
      const s = score(t, kcal, protein, cost, budget);
      if (!best || s < best.score) best = { score: s, picks: [b, l, d, ...c.list] };
      if (s === 0) break;
    }
  }
  return best;
}

// Pick breakfast + lunch + dinner + 1-2 snacks. Same inputs and seed always give the same plan.
// target: { kcal, protein|null }. budget: daily dollars or null. avoid: meal ids to skip when there is a choice.
export function planDay({ library, overrides = {}, target, budget = null, seed = 1, avoid = [] }) {
  const lib = cleanLibrary(library);
  const b = cleanBudget(budget);
  const sort = (arr) => arr.sort((x, y) => x.cost - y.cost);
  const pools = { breakfast: sort(options(lib, overrides, 'breakfast')), lunch: sort(options(lib, overrides, 'lunch')), dinner: sort(options(lib, overrides, 'dinner')) };
  const snacks = options(lib, overrides, 'snack');
  if (!pools.breakfast.length || !pools.lunch.length || !pools.dinner.length || !snacks.length || !target || !(target.kcal > 0)) return null;
  const combos = snackCombos(snacks);
  const skip = new Set(avoid);
  const fresh = Object.fromEntries(Object.entries(pools).map(([k, v]) => [k, v.filter((o) => !skip.has(o.id))]));
  const rnd = mulberry32(seed);
  let best = null;
  if (skip.size && Object.values(fresh).every((v) => v.length)) best = search(fresh, combos.filter((c) => !c.list.some((o) => skip.has(o.id))), target, b, rnd, 500);
  if (!best || best.score !== 0) {
    const full = search(pools, combos, target, b, rnd, 800);
    if (!best || full.score < best.score) best = full;
  }
  const items = best.picks.map(({ id, size }) => ({ id, size }));
  const totals = planTotals(items, lib, overrides);
  return { items, ...totals, ...judge(totals, target, b) };
}

// 7 days, each day gets what is left of the weekly budget divided by the days left, so the week stays inside it.
export function planWeek({ library, overrides = {}, target, weeklyBudget = null, seed = 1, days }) {
  const wb = cleanBudget(weeklyBudget);
  let spent = 0;
  let recent = [];
  const out = [];
  days.forEach((day, i) => {
    const budget = wb === null ? null : Math.max(0, (wb - spent) / (days.length - i));
    const plan = planDay({ library, overrides, target, budget: budget === null ? null : Math.max(budget, 0.01), seed: seed + i * 7919, avoid: recent.flat() });
    if (!plan) return;
    spent = round2(spent + plan.cost);
    recent = [...recent, plan.items.map((x) => x.id)].slice(-2);
    out.push({ day, ...plan });
  });
  return { days: out, cost: round2(spent), ...budgetStatus(spent, wb) };
}

// ---- grocery list: ingredients merged across plans, scaled by size ----
// Without `prices` the total is the sum of meal costs. With `prices` (effectivePrices) the list is bought in whole packs.
export function groceryList(plans, library, overrides = {}, prices = null) {
  const byId = new Map(library.map((m) => [m.id, m]));
  const merged = new Map();
  let total = 0;
  for (const items of asArray(plans)) {
    const t = planTotals(items, library, overrides);
    total += t.cost;
    for (const { meal, size } of t.lines) {
      for (const [name, qty, unit] of byId.get(meal.id).ingredients) {
        const key = `${name.toLowerCase()}|${unit}`;
        const cur = merged.get(key) || { name, unit, qty: 0 };
        cur.qty += qty * size;
        merged.set(key, cur);
      }
    }
  }
  const byName = (a, b) => a.name.localeCompare(b.name);
  const lines = [...merged.values()].map((l) => ({ ...l, qty: Math.round(l.qty * 100) / 100 })).sort(byName);
  if (!prices) return { lines, total: round2(total) };
  const packed = new Map();
  const loose = [];
  for (const l of merged.values()) {
    const it = prices[priceKey(l.name)];
    const f = it ? unitFactor(it, l.unit) : null;
    if (f === null) { loose.push({ name: l.name, unit: l.unit, qty: Math.round(l.qty * 100) / 100, packs: null, cost: null }); continue; }
    const cur = packed.get(priceKey(l.name)) || { name: l.name, it, need: 0 };
    cur.need += l.qty * f;
    packed.set(priceKey(l.name), cur);
  }
  const bought = [...packed.values()].map(({ name, it, need }) => {
    const packs = packsFor(need, it.pack_size);
    return { name, unit: it.unit, qty: Math.round(need * 100) / 100, packs, pack: it.pack, cost: round2(packs * it.pack_price_usd), edited: !!it.edited };
  });
  const all = [...bought, ...loose].sort(byName);
  return { lines: all, total: round2(bought.reduce((s, l) => s + l.cost, 0)), mealsCost: round2(total), unpriced: loose.length };
}

// ---- grocery-first week: one shopping list, and every meal that week is made from it ----
export const cleanExcluded = (v) => [...new Set(asArray(v, (x) => typeof x === 'string' && x.trim()).map(priceKey))];

export function allowedMeals(library, excluded = []) {
  const no = new Set(cleanExcluded(excluded));
  return library.filter((m) => !asArray(m.ingredients).some(([n]) => no.has(priceKey(n))));
}

// Up to 3 meals per slot, leaning to ones that share ingredients with what is already on the list.
function pickMenu(lib, prices, overrides, rnd) {
  const menu = [];
  const have = new Set();
  const added = (m) => asArray(m.ingredients).reduce((s, [n]) => s + (have.has(priceKey(n)) ? 0 : prices?.[priceKey(n)]?.pack_price_usd ?? 0), mealCost(m, overrides));
  for (let round = 0; round < 3; round++) for (const slot of ['dinner', 'lunch', 'breakfast', 'snack']) {
    const pool = lib.filter((m) => m.slot === slot && !menu.includes(m)).sort((a, b) => added(a) - added(b));
    if (!pool.length) continue;
    const m = pool[Math.floor(rnd() ** 2 * Math.min(pool.length, 6))];
    menu.push(m);
    asArray(m.ingredients).forEach(([n]) => have.add(priceKey(n)));
  }
  return menu;
}

// Tries several menus and keeps the best: days on calories, then inside the budget at the register (whole packs), then protein, then price.
// Returns null when the remaining meals can't fill every slot.
export function planGroceryWeek({ library, prices = null, overrides = {}, target, weeklyBudget = null, seed = 1, days, excluded = [], tries = 40 }) {
  const lib = allowedMeals(library, excluded);
  if (!SLOTS.every((s) => lib.some((m) => m.slot === s)) || !target || !(target.kcal > 0)) return null;
  const wb = cleanBudget(weeklyBudget);
  const rnd = mulberry32(seed);
  let best = null;
  for (let i = 0; i < tries; i++) {
    const menu = pickMenu(lib, prices, overrides, rnd);
    const week = planWeek({ library: menu, overrides, target, seed: seed + i * 31, days });
    if (week.days.length !== days.length) continue;
    const groceries = groceryList(week.days.map((d) => d.items), menu, overrides, prices);
    const over = wb === null ? 0 : Math.max(0, round2(groceries.total - wb));
    const score = week.days.filter((d) => !d.calOk).length * 1e6 + (over > 0 ? 1e5 + over * 100 : 0)
      + week.days.filter((d) => !d.proteinOk).length * 20 + groceries.total;
    if (!best || score < best.score) best = { score, days: week.days, groceries, over };
  }
  return best && { days: best.days, groceries: best.groceries, over: best.over };
}

// ---- tracker extras ----
export function dayProtein(meals, day) {
  return mealsOn(meals, day).reduce((s, m) => s + (num(m.protein) && m.protein > 0 ? m.protein : 0), 0);
}

// Blank is fine (no protein). Otherwise a whole number 0..500.
export function parseGrams(text) {
  const t = String(text).trim();
  if (t === '') return { ok: true, value: null };
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 && n <= 500 ? { ok: true, value: n } : { ok: false, value: null };
}
