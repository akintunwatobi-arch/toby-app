import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanProfile, parseProfile, cleanGoal, bmr, maintenance, targets, resolveTarget, cleanBudget, parseMoney, cleanOverrides, budgetStatus,
  cleanLibrary, mealCost, cleanMealPlan, prunePlan, planTotals, judge, mulberry32, planDay, planWeek, groceryList, dayProtein, parseGrams, GOALS } from '../src/tabs/meals-logic.js';
import { save, load } from '../src/store.js';
import { exportAll, importAll } from '../src/backup.js';

const lib = cleanLibrary(JSON.parse(readFileSync(new URL('../data/meals.json', import.meta.url), 'utf8')));
const male = { age: 30, sex: 'male', ft: 5, inch: 10, lb: 180, activity: 'moderate' };
const female = { age: 25, sex: 'female', ft: 5, inch: 4, lb: 130, activity: 'light' };
const WEEK = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'];

// ---- profile ----
test('cleanProfile accepts sane values and rejects nonsense', () => {
  assert.deepEqual(cleanProfile(male), male);
  for (const bad of [null, [], 'x', { ...male, age: 5 }, { ...male, age: 120 }, { ...male, age: 30.5 }, { ...male, sex: 'x' }, { ...male, ft: 9 }, { ...male, inch: 12 },
    { ...male, lb: 20 }, { ...male, lb: '180' }, { ...male, activity: 'extreme' }, { ...male, lb: NaN }, { age: 30 }]) assert.equal(cleanProfile(bad), null);
});
test('parseProfile turns form text into a profile or a clear error', () => {
  const ok = parseProfile({ age: ' 30 ', sex: 'male', ft: '5', inch: '10', lb: '180.5', activity: 'light' });
  assert.deepEqual(ok.profile, { age: 30, sex: 'male', ft: 5, inch: 10, lb: 180.5, activity: 'light' });
  assert.match(parseProfile({ ...male, age: '' }).error, /Age/);
  assert.match(parseProfile({ ...male, age: '9' }).error, /Age/);
  assert.match(parseProfile({ ...male, ft: '12' }).error, /feet/);
  assert.match(parseProfile({ ...male, lb: 'abc' }).error, /Weight/);
  assert.match(parseProfile({ ...male, sex: '' }).error, /male or female/);
  assert.match(parseProfile({ ...male, activity: 'x' }).error, /activity/i);
});

// ---- targets ----
test('BMR (Mifflin-St Jeor) and maintenance', () => {
  // 180 lb = 81.65 kg, 70 in = 177.8 cm
  assert.ok(Math.abs(bmr(male) - (10 * 81.6466266 + 6.25 * 177.8 - 150 + 5)) < 0.01);
  assert.ok(Math.abs(bmr({ ...male, sex: 'female' }) - (bmr(male) - 166)) < 0.01);
  assert.ok(Math.abs(maintenance(male) - bmr(male) * 1.55) < 0.01);
  for (const [a, f] of [['sedentary', 1.2], ['light', 1.375], ['moderate', 1.55], ['very', 1.725]]) {
    assert.ok(Math.abs(maintenance({ ...male, activity: a }) - bmr(male) * f) < 0.01);
  }
});
test('each goal scales maintenance and rounds to 10', () => {
  const m = maintenance(male);
  assert.equal(targets(male, 'lean').kcal, Math.round((m * 0.8) / 10) * 10);
  assert.equal(targets(male, 'moderate').kcal, Math.round(m / 10) * 10);
  assert.equal(targets(male, 'bulk').kcal, Math.round((m * 1.1) / 10) * 10);
  assert.equal(targets(male, 'moderate').maintenance, targets(male, 'moderate').kcal);
  assert.equal(targets(male, 'nonsense').kcal, targets(male, 'moderate').kcal); // unknown goal -> moderate
  assert.ok(targets(male, 'lean').kcal < targets(male, 'moderate').kcal && targets(male, 'moderate').kcal < targets(male, 'bulk').kcal);
  for (const g of Object.keys(GOALS)) assert.equal(targets(male, g).kcal % 10, 0);
});
test('safety floor: 1500 male, 1200 female, with a flag', () => {
  const small = { age: 70, sex: 'female', ft: 4, inch: 10, lb: 100, activity: 'sedentary' };
  const t = targets(small, 'lean');
  assert.equal(t.kcal, 1200);
  assert.equal(t.floorApplied, true);
  const smallMale = { ...small, sex: 'male', lb: 110 };
  const tm = targets(smallMale, 'lean');
  assert.equal(tm.kcal, 1500);
  assert.equal(tm.floorApplied, true);
  assert.equal(targets(male, 'lean').floorApplied, false);
});
test('protein per lb by goal, fat 25% of calories, carbs from the rest', () => {
  const l = targets(male, 'lean');
  const mo = targets(male, 'moderate');
  const b = targets(male, 'bulk');
  assert.equal(l.protein, 180);
  assert.equal(mo.protein, 144);
  assert.equal(b.protein, 162);
  assert.equal(l.fat, Math.round((l.kcal * 0.25) / 9));
  assert.equal(l.carbs, Math.round((l.kcal - l.protein * 4 - l.fat * 9) / 4));
  assert.ok(Math.abs(l.protein * 4 + l.fat * 9 + l.carbs * 4 - l.kcal) <= 8);
  assert.ok(targets(female, 'moderate').carbs >= 0);
});
test('resolveTarget: profile wins, old calGoal is only a fallback', () => {
  assert.equal(resolveTarget({ profile: male, goal: 'lean', calGoal: 1800 }).kcal, targets(male, 'lean').kcal);
  assert.equal(resolveTarget({ profile: male, goal: null, calGoal: 1800 }).kcal, targets(male, 'moderate').kcal);
  assert.equal(resolveTarget({ profile: { age: 1 }, goal: 'lean', calGoal: 1800 }).source, 'legacy'); // bad profile -> fallback
  const legacy = resolveTarget({ profile: null, goal: 'lean', calGoal: 1800 });
  assert.deepEqual([legacy.kcal, legacy.protein, legacy.source], [1800, null, 'legacy']);
  assert.equal(resolveTarget({ profile: null, goal: null, calGoal: null }), null);
  assert.equal(resolveTarget({ profile: null, goal: null, calGoal: -5 }), null);
  assert.equal(cleanGoal('lean'), 'lean');
  for (const bad of ['x', 5, null, undefined, 'toString']) assert.equal(cleanGoal(bad), null);
});

// ---- money ----
test('budget and money parsing, overrides and status math', () => {
  assert.equal(cleanBudget(70), 70);
  for (const bad of [0, -1, NaN, '70', null, undefined, 99999]) assert.equal(cleanBudget(bad), null);
  assert.equal(parseMoney('$12.5'), 12.5);
  assert.equal(parseMoney(' 70 '), 70);
  for (const bad of ['', 'abc', '-3', '1.234', '1e3', '99999999']) assert.equal(parseMoney(bad), null);
  assert.deepEqual(cleanOverrides({ a: 2.5, b: -1, c: 'x', d: 1000, e: 0 }), { a: 2.5, e: 0 });
  assert.deepEqual(cleanOverrides([1]), {});
  assert.deepEqual(budgetStatus(40, 100), { spent: 40, budget: 100, left: 60, over: 0, pct: 40 });
  assert.deepEqual(budgetStatus(130, 100), { spent: 130, budget: 100, left: 0, over: 30, pct: 100 });
  assert.deepEqual(budgetStatus(40, null), { spent: 40, budget: null, left: null, over: 0, pct: 0 });
  assert.equal(mealCost({ id: 'a', est_cost_usd: 2 }, { a: 3 }), 3);
  assert.equal(mealCost({ id: 'a', est_cost_usd: 2 }, {}), 2);
});

// ---- library ----
test('library file is clean and realistic', () => {
  const raw = JSON.parse(readFileSync(new URL('../data/meals.json', import.meta.url), 'utf8'));
  assert.equal(lib.length, raw.length); // nothing dropped by the cleaner
  assert.ok(lib.length >= 30 && lib.length <= 45);
  for (const slot of ['breakfast', 'lunch', 'dinner', 'snack']) assert.ok(lib.filter((m) => m.slot === slot).length >= 8, slot);
  for (const m of lib) {
    assert.ok(m.ingredients.length >= 1, m.id);
    assert.ok(m.protein_g * 4 <= m.kcal * 0.75, `${m.id} protein share`); // protein calories stay under 75% (nonfat yogurt is the extreme)
    assert.ok(m.est_cost_usd >= 0.1 && m.est_cost_usd <= 6, `${m.id} cost`);
    if (m.slot !== 'snack') assert.ok(m.kcal >= 250 && m.kcal <= 850 && m.est_cost_usd / (m.kcal / 100) < 1.2, `${m.id} per-meal sanity`);
    else assert.ok(m.kcal >= 80 && m.kcal <= 320, m.id);
  }
});
test('cleanLibrary drops bad and duplicate entries', () => {
  const good = { id: 'x', name: 'X', slot: 'lunch', kcal: 400, protein_g: 20, est_cost_usd: 2, ingredients: [['a', 1, 'cup'], ['bad'], 'no'] };
  const out = cleanLibrary([good, good, { ...good, id: 'y', slot: 'brunch' }, { ...good, id: 'z', kcal: 0 }, null, 'x', { ...good, id: 'w', est_cost_usd: 'a' }]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].ingredients, [['a', 1, 'cup']]);
  assert.deepEqual(cleanLibrary(null), []);
  assert.deepEqual(cleanLibrary({}), []);
});

// ---- plan storage ----
test('cleanMealPlan and prunePlan guard bad data', () => {
  assert.deepEqual(cleanMealPlan(null), {});
  assert.deepEqual(cleanMealPlan([1]), {});
  const p = cleanMealPlan({ '2026-12-01': [{ id: 'a', size: 1 }, { id: 'b', size: 2 }, { id: 5, size: 1 }, null, { id: 'c', size: 1.5, extra: 1 }], bad: [{ id: 'a', size: 1 }], '2026-12-02': 'x', '2026-12-03': [] });
  assert.deepEqual(p, { '2026-12-01': [{ id: 'a', size: 1 }, { id: 'c', size: 1.5 }] });
  assert.deepEqual(Object.keys(prunePlan({ '2026-11-01': [{ id: 'a', size: 1 }], '2026-12-01': [{ id: 'a', size: 1 }] }, '2026-11-17')), ['2026-12-01']);
});

// ---- planner ----
test('seeded random is deterministic', () => {
  const a = mulberry32(42); const b = mulberry32(42);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  assert.notEqual(mulberry32(1)(), mulberry32(2)());
});
for (const [name, p] of [['male', male], ['female', female]]) {
  for (const goal of Object.keys(GOALS)) {
    test(`planDay lands within 7% of calories and protein for ${name} / ${goal}`, () => {
      const target = targets(p, goal);
      for (const seed of [1, 2, 3, 99]) {
        const r = planDay({ library: lib, target, seed });
        assert.ok(r.calOk, `seed ${seed}: ${r.kcal} vs ${target.kcal}`);
        assert.ok(Math.abs(r.kcal - target.kcal) <= target.kcal * 0.07);
        assert.ok(r.proteinOk, `seed ${seed}: protein ${r.protein} vs ${target.protein}`);
        assert.ok(r.protein >= target.protein * 0.85);
        const slots = r.items.map((i) => lib.find((m) => m.id === i.id).slot);
        assert.deepEqual(slots.slice(0, 3), ['breakfast', 'lunch', 'dinner']);
        assert.ok([1, 2].includes(slots.length - 3) && slots.slice(3).every((s) => s === 'snack'));
        const t = planTotals(r.items, lib);
        assert.deepEqual([r.kcal, r.protein, r.cost], [t.kcal, t.protein, t.cost]); // reported numbers match the items
      }
    });
  }
}
test('planDay is deterministic by seed, and seeds vary the plan', () => {
  const target = targets(male, 'moderate');
  const a = planDay({ library: lib, target, seed: 7 });
  assert.deepEqual(planDay({ library: lib, target, seed: 7 }), a);
  const distinct = new Set([1, 2, 3, 4, 5, 6].map((s) => JSON.stringify(planDay({ library: lib, target, seed: s }).items)));
  assert.ok(distinct.size >= 4);
});
test('planDay respects a daily budget', () => {
  const target = targets(male, 'moderate');
  for (const budget of [8, 10, 12]) {
    const r = planDay({ library: lib, target, budget, seed: 3 });
    assert.ok(r.cost <= budget, `${r.cost} <= ${budget}`);
    assert.equal(r.over, 0);
    assert.ok(r.calOk);
  }
});
test('planDay with an impossible budget returns the cheapest close plan and the overage', () => {
  const target = targets(male, 'moderate');
  const r = planDay({ library: lib, target, budget: 2, seed: 3 });
  assert.ok(r.calOk);
  assert.ok(r.cost > 2);
  assert.equal(r.over, Math.round((r.cost - 2) * 100) / 100);
  const looser = planDay({ library: lib, target, budget: 7, seed: 3 });
  assert.ok(r.cost <= looser.cost + 0.01); // under pressure it goes cheaper, not pricier
});
test('cost overrides change what the planner and totals use', () => {
  const target = targets(female, 'moderate');
  const r = planDay({ library: lib, target, seed: 4 });
  const first = r.items[0].id;
  const base = planTotals(r.items, lib);
  const edited = planTotals(r.items, lib, { [first]: 50 });
  assert.ok(edited.cost > base.cost + 40);
  const cheap = Object.fromEntries(lib.map((m) => [m.id, 0.01]));
  assert.ok(planDay({ library: lib, target, seed: 4, budget: 1, overrides: cheap }).cost <= 1);
});
test('avoid list steers away from recent meals when it can', () => {
  const target = targets(male, 'moderate');
  const a = planDay({ library: lib, target, seed: 5 });
  const b = planDay({ library: lib, target, seed: 5, avoid: a.items.map((i) => i.id) });
  assert.equal(b.items.filter((i) => a.items.some((x) => x.id === i.id)).length, 0);
});
test('planDay returns null without a usable library or target', () => {
  assert.equal(planDay({ library: [], target: targets(male, 'lean') }), null);
  assert.equal(planDay({ library: lib, target: null }), null);
  assert.equal(planDay({ library: lib, target: { kcal: 0, protein: 0 } }), null);
  assert.equal(planDay({ library: lib.filter((m) => m.slot !== 'dinner'), target: targets(male, 'lean') }), null);
});
test('an out-of-range target still returns a plan, flagged as off', () => {
  const r = planDay({ library: lib, target: { kcal: 9000, protein: 100 }, seed: 1 });
  assert.equal(r.calOk, false);
  assert.ok(r.kcal > 3000);
});
test('judge reports calories, protein and overage', () => {
  const t = { kcal: 2000, protein: 100 };
  assert.deepEqual(judge({ kcal: 2100, protein: 90, cost: 10 }, t, 8), { calOk: true, proteinOk: true, over: 2 });
  assert.deepEqual(judge({ kcal: 2200, protein: 80, cost: 10 }, t, null), { calOk: false, proteinOk: false, over: 0 });
  assert.equal(judge({ kcal: 2000, protein: 0, cost: 1 }, { kcal: 2000, protein: null }).proteinOk, true);
});

// ---- week + budget ----
test('planWeek builds 7 days inside the weekly budget', () => {
  const target = targets(male, 'moderate');
  const w = planWeek({ library: lib, target, weeklyBudget: 80, seed: 11, days: WEEK });
  assert.equal(w.days.length, 7);
  assert.deepEqual(w.days.map((d) => d.day), WEEK);
  assert.ok(w.cost <= 80, `${w.cost}`);
  assert.equal(w.cost, Math.round(w.days.reduce((s, d) => s + d.cost, 0) * 100) / 100);
  assert.equal(w.over, 0);
  assert.ok(w.days.every((d) => d.calOk));
  assert.ok(new Set(w.days.map((d) => JSON.stringify(d.items))).size >= 5); // not the same day seven times
  assert.deepEqual(planWeek({ library: lib, target, weeklyBudget: 80, seed: 11, days: WEEK }), w); // deterministic
});
test('planWeek with no budget is unlimited, with a tight one reports the overage', () => {
  const target = targets(male, 'moderate');
  const free = planWeek({ library: lib, target, weeklyBudget: null, seed: 2, days: WEEK });
  assert.equal(free.budget, null);
  assert.equal(free.days.length, 7);
  const tight = planWeek({ library: lib, target, weeklyBudget: 20, seed: 2, days: WEEK });
  assert.equal(tight.days.length, 7);
  assert.ok(tight.over > 0);
  assert.equal(tight.over, Math.round((tight.cost - 20) * 100) / 100);
  assert.ok(tight.cost < free.cost);
});

// ---- grocery ----
test('groceryList merges ingredients across days and scales by size', () => {
  const l = [
    { id: 'a', name: 'A', slot: 'lunch', kcal: 100, protein_g: 5, est_cost_usd: 1, ingredients: [['Eggs', 2, 'ea'], ['rice', 1, 'cup']] },
    { id: 'b', name: 'B', slot: 'dinner', kcal: 100, protein_g: 5, est_cost_usd: 2, ingredients: [['eggs', 3, 'ea'], ['rice', 0.5, 'cup'], ['milk', 1, 'cup']] },
  ];
  const g = groceryList([[{ id: 'a', size: 1 }, { id: 'b', size: 1.5 }], [{ id: 'a', size: 1 }, { id: 'gone', size: 1 }]], l);
  assert.deepEqual(g.lines, [
    { name: 'Eggs', unit: 'ea', qty: 8.5 }, // 2 + 4.5 + 2
    { name: 'milk', unit: 'cup', qty: 1.5 },
    { name: 'rice', unit: 'cup', qty: 2.75 }, // 1 + .75 + 1
  ]);
  assert.equal(g.total, 5); // 1 + 3 + 1, unknown id skipped
  assert.deepEqual(groceryList(null, l), { lines: [], total: 0 });
  assert.equal(groceryList([[{ id: 'a', size: 1 }]], l, { a: 4 }).total, 4); // override
});
test('grocery list for a real week has a total equal to the planned cost', () => {
  const target = targets(female, 'lean');
  const w = planWeek({ library: lib, target, weeklyBudget: null, seed: 3, days: WEEK });
  const g = groceryList(w.days.map((d) => d.items), lib);
  assert.equal(g.total, w.cost);
  assert.ok(g.lines.length >= 8);
});

// ---- tracker extras ----
test('dayProtein sums logged grams and ignores missing ones', () => {
  const meals = { '2026-12-01': [{ id: 'a', name: 'A', cal: 300, protein: 20 }, { id: 'b', name: 'B', cal: 100 }, { id: 'c', name: 'C', cal: 5, protein: -3 }] };
  assert.equal(dayProtein(meals, '2026-12-01'), 20);
  assert.equal(dayProtein(meals, '2026-12-02'), 0);
  assert.deepEqual(parseGrams(' 25 '), { ok: true, value: 25 });
  assert.deepEqual(parseGrams(''), { ok: true, value: null });
  for (const bad of ['x', '-1', '1.5', '999']) assert.equal(parseGrams(bad).ok, false);
});

// ---- backup round trip for the new keys ----
function makeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
const fresh = () => Object.defineProperty(globalThis, 'localStorage', { value: makeStorage(), configurable: true, writable: true });
let original;
beforeEach(() => { original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'); fresh(); });
afterEach(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });

test('meal planner keys round-trip through backup', () => {
  const data = { profile: male, goal: 'lean', weeklyBudget: 75, mealPlan: { '2026-12-01': [{ id: 'a', size: 1.5 }] }, mealCostOverrides: { a: 2.5 } };
  for (const [k, v] of Object.entries(data)) save(k, v);
  const json = exportAll();
  assert.deepEqual(JSON.parse(json).data, data);
  fresh();
  assert.equal(importAll(json).written, 5);
  for (const [k, v] of Object.entries(data)) assert.deepEqual(load(k, null), v);
});
test('wrong-typed meal planner values in a backup are skipped', () => {
  save('goal', 'bulk');
  const r = importAll(JSON.stringify({ version: 1, data: { profile: 'x', goal: 5, weeklyBudget: '70', mealPlan: [], mealCostOverrides: 'x' } }));
  assert.equal(r.written, 0);
  assert.equal(load('goal', null), 'bulk');
  assert.equal(load('profile', 'none'), 'none');
});
test('old data without the new keys still resolves to the old calorie goal', () => {
  save('calGoal', 2200);
  save('meals', { '2026-12-01': [{ id: 'a', name: 'Eggs', cal: 300 }] });
  const t = resolveTarget({ profile: load('profile', null), goal: load('goal', null), calGoal: load('calGoal', null) });
  assert.deepEqual([t.kcal, t.source], [2200, 'legacy']);
});
