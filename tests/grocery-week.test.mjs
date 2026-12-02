import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanLibrary, planGroceryWeek, allowedMeals, targets } from '../src/tabs/meals-logic.js';
import { cleanPriceTable, effectivePrices, applyPrices, priceKey } from '../src/tabs/prices-logic.js';

const json = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const prices = effectivePrices(cleanPriceTable(json('prices.json')));
const library = applyPrices(cleanLibrary(json('meals.json')), prices);
const target = targets({ age: 25, sex: 'male', ft: 5, inch: 10, lb: 170, activity: 'light' }, 'moderate');
const days = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'];
const run = (o = {}) => planGroceryWeek({ library, prices, target, weeklyBudget: 90, seed: 5, days, ...o });
const namesUsed = (w) => w.days.flatMap((d) => d.items).flatMap((i) => library.find((m) => m.id === i.id).ingredients.map(([n]) => priceKey(n)));

test('a week: 7 days, every meal ingredient is on the shopping list, calories on target', () => {
  const t0 = Date.now();
  const w = run();
  assert.equal(w.days.length, 7);
  const listed = new Set(w.groceries.lines.map((l) => priceKey(l.name)));
  for (const n of namesUsed(w)) assert.ok(listed.has(n), n);
  assert.ok(w.days.every((d) => d.calOk));
  assert.equal(w.over, Math.max(0, Math.round((w.groceries.total - 90) * 100) / 100));
  console.log(`# groceries $${w.groceries.total}, ${w.groceries.lines.length} items, over $${w.over}, ${Date.now() - t0} ms`);
});

test('a removed ingredient never comes back', () => {
  const first = run().groceries.lines[0].name;
  const w = run({ excluded: [first] });
  assert.ok(w);
  assert.ok(!namesUsed(w).includes(priceKey(first)));
  assert.ok(allowedMeals(library, [first]).length < library.length);
});

test('same seed same week; nothing left to cook gives null', () => {
  assert.deepEqual(run(), run());
  assert.equal(run({ excluded: Object.keys(prices) }), null);
});
