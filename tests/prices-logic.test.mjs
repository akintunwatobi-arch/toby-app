import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanPriceTable, cleanPriceOverrides, parsePackPrice, effectivePrices, unitFactor, ingredientCost, mealCostFromIngredients, applyPrices, packsFor, priceKey } from '../src/tabs/prices-logic.js';
import { cleanLibrary, cleanOverrides, planDay, planWeek, planTotals, groceryList, targets, GOALS } from '../src/tabs/meals-logic.js';
import { save, load } from '../src/store.js';
import { exportAll, importAll } from '../src/backup.js';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const raw = cleanLibrary(read('../data/meals.json'));
const table = cleanPriceTable(read('../data/prices.json'));
const prices = effectivePrices(table);
const lib = applyPrices(raw, prices);
const male = { age: 30, sex: 'male', ft: 5, inch: 10, lb: 180, activity: 'moderate' };
const female = { age: 25, sex: 'female', ft: 5, inch: 4, lb: 130, activity: 'light' };
const WEEK = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'];
const eggs = { pack_price_usd: 3.6, pack_size: 12, unit: 'ea', pack: 'dozen' };
const mini = (items) => effectivePrices(cleanPriceTable({ prices_as_of: '2026-07-01', items }));

// ---- the price file ----
test('price file is clean, dated, and covers every ingredient in the meal library', () => {
  const file = read('../data/prices.json');
  assert.equal(Object.keys(table.items).length, Object.keys(file.items).length); // nothing dropped by the cleaner
  assert.match(table.asOf, /^\d{4}-\d{2}-\d{2}$/);
  for (const m of raw) for (const [name, qty, unit] of m.ingredients) {
    assert.notEqual(ingredientCost(prices, name, qty, unit), null, `${m.id}: ${name} (${unit}) has no price`);
  }
  for (const [k, it] of Object.entries(table.items)) {
    assert.equal(k, k.toLowerCase());
    assert.ok(it.pack_price_usd >= 0.3 && it.pack_price_usd <= 15, `${k} price`);
  }
});
test('ingredient-based meal costs stay realistic and close to the old hand-typed estimates', () => {
  for (const m of lib) {
    assert.equal(m.priced, true, m.id);
    const old = raw.find((x) => x.id === m.id).est_cost_usd;
    assert.ok(m.est_cost_usd >= 0.1 && m.est_cost_usd <= 4.5, `${m.id} ${m.est_cost_usd}`);
    assert.ok(Math.abs(m.est_cost_usd - old) <= Math.max(0.6, old * 0.6), `${m.id}: ${m.est_cost_usd} vs ${old}`);
  }
});

// ---- table cleaning and parsing ----
test('cleanPriceTable keeps good entries, lowercases names, drops bad ones', () => {
  const t = cleanPriceTable({ prices_as_of: '2026-07-01', items: {
    Eggs: eggs, bad1: { ...eggs, pack_price_usd: 0 }, bad2: { ...eggs, pack_size: -1 }, bad3: { ...eggs, unit: '' }, bad4: 'x', bad5: { ...eggs, pack_price_usd: '3' },
    bad6: { ...eggs, pack_price_usd: 9999 }, milk: { pack_price_usd: 3, pack_size: 16, unit: 'cup', conv: { tbsp: 0.0625, bad: -1, worse: 'x' } } } });
  assert.deepEqual(Object.keys(t.items).sort(), ['eggs', 'milk']);
  assert.equal(t.items.eggs.pack, 'dozen');
  assert.equal(t.items.milk.pack, '16 cup'); // no label -> made from size and unit
  assert.deepEqual(t.items.milk.conv, { tbsp: 0.0625 });
  assert.equal(t.asOf, '2026-07-01');
  for (const bad of [null, undefined, 5, 'x', [], {}, { items: [] }, { items: 'x' }]) assert.deepEqual(cleanPriceTable(bad).items, {});
  assert.equal(cleanPriceTable({ items: {} }).asOf, null);
});
test('cleanPriceOverrides and parsePackPrice validate prices', () => {
  assert.deepEqual(cleanPriceOverrides({ Eggs: 4.5, milk: 0, bad: -1, str: '3', nan: NaN, big: 501, '': 2, ok: 0.01 }), { eggs: 4.5, ok: 0.01 });
  for (const bad of [null, [1], 'x', 7, undefined]) assert.deepEqual(cleanPriceOverrides(bad), {});
  assert.equal(parsePackPrice('3.49'), 3.49);
  assert.equal(parsePackPrice(' $12 '), 12);
  for (const bad of ['', 'abc', '0', '0.00', '-3', '3.499', '1e2', '501', '1,50', '$']) assert.equal(parsePackPrice(bad), null, bad);
  assert.equal(priceKey('  Nonfat Greek Yogurt '), 'nonfat greek yogurt');
});

// ---- price math ----
test('ingredient cost is qty x pack price / pack size, with unit conversion', () => {
  const p = mini({ eggs, 'nonfat greek yogurt': { pack_price_usd: 4.8, pack_size: 3.2, unit: 'cup', conv: { tbsp: 0.0625 } } });
  assert.equal(ingredientCost(p, 'Eggs', 3, 'ea'), 0.9); // 3 x 3.60 / 12
  assert.equal(ingredientCost(p, 'nonfat Greek yogurt', 1, 'cup'), 1.5);
  assert.equal(ingredientCost(p, 'nonfat Greek yogurt', 2, 'tbsp'), 0.1875); // 2/16 cup
  assert.equal(unitFactor(p.eggs, 'cup'), null);
  assert.equal(ingredientCost(p, 'eggs', 1, 'cup'), null); // unit the pack cannot be measured in
  assert.equal(ingredientCost(p, 'unicorn', 1, 'ea'), null);
  assert.equal(ingredientCost(p, 'eggs', NaN, 'ea'), null);
});
test('meal cost comes from ingredients and falls back to est_cost_usd when one is unpriced', () => {
  const p = mini({ eggs, toast: { pack_price_usd: 2, pack_size: 20, unit: 'slice' } });
  const meal = { id: 'm', name: 'M', slot: 'breakfast', kcal: 300, protein_g: 20, est_cost_usd: 9, ingredients: [['eggs', 2, 'ea'], ['toast', 2, 'slice']] };
  assert.equal(mealCostFromIngredients(meal, p), 0.8); // 0.60 + 0.20
  const [a] = applyPrices([meal], p);
  assert.deepEqual([a.est_cost_usd, a.priced], [0.8, true]);
  const [b] = applyPrices([{ ...meal, ingredients: [...meal.ingredients, ['mystery', 1, 'ea']] }], p);
  assert.deepEqual([b.est_cost_usd, b.priced], [9, false]); // fallback
  const [c] = applyPrices([{ ...meal, ingredients: [] }], p);
  assert.equal(c.est_cost_usd, 9);
  assert.equal(applyPrices([meal], {})[0].est_cost_usd, 9); // no price table at all
});
test('per-ingredient price edits change meal costs; whole-meal overrides still win', () => {
  const t = cleanPriceTable(read('../data/prices.json'));
  const base = applyPrices(raw, effectivePrices(t));
  const edited = effectivePrices(t, { eggs: t.items.eggs.pack_price_usd * 2, 'unknown thing': 5 });
  assert.equal(edited.eggs.edited, true);
  assert.equal(edited.milk.edited, false);
  assert.equal(edited['unknown thing'], undefined);
  const dear = applyPrices(raw, edited);
  const m = (l, id) => l.find((x) => x.id === id);
  assert.ok(m(dear, 'b-eggs-toast').est_cost_usd > m(base, 'b-eggs-toast').est_cost_usd + 0.5);
  assert.equal(m(dear, 'b-oats-banana-pb').est_cost_usd, m(base, 'b-oats-banana-pb').est_cost_usd); // no eggs in it
  const items = [{ id: 'b-eggs-toast', size: 1 }];
  assert.equal(planTotals(items, dear, { 'b-eggs-toast': 0.5 }).cost, 0.5); // mealCostOverrides wins
  assert.equal(planTotals(items, dear, {}).cost, m(dear, 'b-eggs-toast').est_cost_usd);
});

// ---- pack rounding and the grocery list ----
test('packsFor rounds up to whole packs, never zero, ignores float noise', () => {
  assert.equal(packsFor(12, 12), 1);
  assert.equal(packsFor(12.5, 12), 2);
  assert.equal(packsFor(24.0000001, 12), 2);
  assert.equal(packsFor(0.2, 12), 1);
  assert.equal(packsFor(25, 12), 3);
});
const tiny = [
  { id: 'a', name: 'A', slot: 'lunch', kcal: 100, protein_g: 5, est_cost_usd: 1, ingredients: [['Eggs', 7, 'ea'], ['nonfat Greek yogurt', 8, 'tbsp'], ['mystery', 1, 'ea']] },
  { id: 'b', name: 'B', slot: 'dinner', kcal: 100, protein_g: 5, est_cost_usd: 2, ingredients: [['eggs', 4, 'ea'], ['nonfat Greek yogurt', 1, 'cup']] },
];
const tp = mini({ eggs, 'nonfat greek yogurt': { pack_price_usd: 4.8, pack_size: 3.2, unit: 'cup', pack: '32 oz tub', conv: { tbsp: 0.0625 } } });
test('grocery list buys whole packs, merges units of one pack, and lists unpriced items without a price', () => {
  const g = groceryList([[{ id: 'a', size: 1 }, { id: 'b', size: 1.5 }]], tiny, {}, tp);
  const by = Object.fromEntries(g.lines.map((l) => [l.name.toLowerCase(), l]));
  assert.deepEqual([by.eggs.packs, by.eggs.pack, by.eggs.cost], [2, 'dozen', 7.2]); // 7 + 4 x 1.5 = 13 eggs -> 2 dozen
  assert.equal(by.eggs.qty, 13);
  assert.equal(by['nonfat greek yogurt'].qty, 2); // 8 tbsp = 0.5 cup, plus 1.5 cup
  assert.deepEqual([by['nonfat greek yogurt'].packs, by['nonfat greek yogurt'].cost], [1, 4.8]);
  assert.equal(by.mystery.packs, null);
  assert.equal(by.mystery.cost, null);
  assert.equal(g.unpriced, 1);
  assert.equal(g.total, 12); // 7.2 + 4.8, unpriced item not counted
  assert.equal(g.mealsCost, 4); // per-serving costs: 1 + 2 x 1.5
});
test('without prices the grocery list is unchanged (old path)', () => {
  const g = groceryList([[{ id: 'a', size: 1 }]], tiny);
  assert.equal(g.total, 1);
  assert.equal(g.lines.length, 3);
  assert.equal(g.mealsCost, undefined);
});
test('a price edit changes the shopping total, and bigger packs mean fewer packs', () => {
  const plan = [[{ id: 'a', size: 1 }, { id: 'b', size: 1.5 }]];
  const dear = effectivePrices(cleanPriceTable({ items: { eggs } }), { eggs: 5 });
  assert.equal(groceryList(plan, tiny, {}, dear).lines.find((l) => l.name === 'Eggs').cost, 10); // 2 packs x 5.00
  assert.equal(groceryList(plan, tiny, {}, dear).lines.find((l) => l.name === 'Eggs').edited, true);
  const big = mini({ eggs: { ...eggs, pack_size: 18, pack: '18 count' } });
  assert.equal(groceryList(plan, tiny, {}, big).lines.find((l) => l.name === 'Eggs').packs, 1);
});
test('a real week: whole-pack shopping total is at least the per-serving cost, with no unpriced items', () => {
  const t = targets(female, 'moderate');
  const w = planWeek({ library: lib, target: t, weeklyBudget: null, seed: 3, days: WEEK });
  const g = groceryList(w.days.map((d) => d.items), lib, {}, prices);
  assert.equal(g.unpriced, 0);
  assert.equal(g.mealsCost, w.cost);
  assert.ok(g.total >= g.mealsCost - 0.01, `${g.total} vs ${g.mealsCost}`);
  assert.ok(g.lines.every((l) => Number.isInteger(l.packs) && l.packs >= 1 && l.cost > 0));
  assert.equal(Math.round(g.lines.reduce((s, l) => s + l.cost, 0) * 100) / 100, g.total);
});

// ---- planner on ingredient-based prices ----
for (const [name, p] of [['male', male], ['female', female]]) {
  for (const goal of Object.keys(GOALS)) {
    test(`priced planner: ${name} / ${goal} stays within 7% calories, protein met, daily cost realistic`, () => {
      const t = targets(p, goal);
      const costs = [];
      for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
        const r = planDay({ library: lib, target: t, seed });
        assert.ok(r.calOk && r.proteinOk, `seed ${seed}`);
        assert.ok(Math.abs(r.kcal - t.kcal) <= t.kcal * 0.07);
        costs.push(r.cost);
      }
      const mean = costs.reduce((a, b) => a + b, 0) / costs.length;
      assert.ok(mean >= 6 && mean <= 11, `mean daily cost ${mean.toFixed(2)}`);
      assert.ok(Math.min(...costs) >= 4 && Math.max(...costs) <= 13, costs.join(','));
    });
  }
}
test('priced planner respects daily and weekly budgets', () => {
  const t = targets(male, 'moderate');
  for (const budget of [10, 12]) {
    const r = planDay({ library: lib, target: t, budget, seed: 3 });
    assert.ok(r.cost <= budget && r.over === 0 && r.calOk);
  }
  const w = planWeek({ library: lib, target: t, weeklyBudget: 80, seed: 11, days: WEEK });
  assert.ok(w.cost <= 80 && w.over === 0 && w.days.every((d) => d.calOk), `${w.cost}`);
  const dearer = applyPrices(raw, effectivePrices(table, Object.fromEntries(Object.keys(table.items).map((k) => [k, table.items[k].pack_price_usd * 2]))));
  assert.ok(planWeek({ library: dearer, target: t, weeklyBudget: null, seed: 11, days: WEEK }).cost > planWeek({ library: lib, target: t, weeklyBudget: null, seed: 11, days: WEEK }).cost * 1.6);
});

// ---- storage: backup round trip, bad data, old data ----
function makeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
const fresh = () => Object.defineProperty(globalThis, 'localStorage', { value: makeStorage(), configurable: true, writable: true });
let original;
beforeEach(() => { original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'); fresh(); });
afterEach(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });

test('priceOverrides round-trips through backup next to mealCostOverrides', () => {
  const data = { priceOverrides: { eggs: 4.25, milk: 3.9 }, mealCostOverrides: { 'b-eggs-toast': 1.2 } };
  for (const [k, v] of Object.entries(data)) save(k, v);
  const json = exportAll();
  assert.deepEqual(JSON.parse(json).data, data);
  fresh();
  assert.equal(importAll(json).written, 2);
  for (const [k, v] of Object.entries(data)) assert.deepEqual(load(k, null), v);
});
test('a wrong-typed priceOverrides in a backup is skipped, and junk inside the object is cleaned on read', () => {
  save('priceOverrides', { eggs: 4 });
  assert.equal(importAll(JSON.stringify({ version: 1, data: { priceOverrides: 'x' } })).written, 0);
  assert.equal(importAll(JSON.stringify({ version: 1, data: { priceOverrides: [1] } })).written, 0);
  assert.deepEqual(load('priceOverrides', null), { eggs: 4 });
  importAll(JSON.stringify({ version: 1, data: { priceOverrides: { eggs: 'free', milk: -2, rice: 3.5 } } }));
  assert.deepEqual(cleanPriceOverrides(load('priceOverrides', {})), { rice: 3.5 });
});
test('old data (only mealCostOverrides, no priceOverrides) still works', () => {
  save('mealCostOverrides', { 'b-eggs-toast': 2.75, 'l-chicken-wrap': 'bad' });
  const over = cleanOverrides(load('mealCostOverrides', {}));
  const priceOv = cleanPriceOverrides(load('priceOverrides', {})); // key missing -> empty
  assert.deepEqual(priceOv, {});
  const items = [{ id: 'b-eggs-toast', size: 1 }, { id: 'l-chicken-wrap', size: 1 }];
  const l = applyPrices(raw, effectivePrices(table, priceOv));
  const tot = planTotals(items, l, over);
  assert.equal(tot.lines[0].cost, 2.75);
  assert.equal(tot.lines[1].cost, l.find((m) => m.id === 'l-chicken-wrap').est_cost_usd);
});
