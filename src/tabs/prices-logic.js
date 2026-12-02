import { isObj } from '../guards.js';

// Ingredient price table (data/prices.json) and the user's per-ingredient edits.
// Walmart-style estimates only: nothing here calls a network service.
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const round2 = (n) => Math.round(n * 100) / 100;
export const priceKey = (name) => String(name).trim().toLowerCase();
export const MAX_PACK_PRICE = 500;

// Raw JSON in, { asOf, items } out. Items are keyed by lowercase name; bad entries are dropped.
export function cleanPriceTable(v) {
  const items = {};
  for (const [name, p] of Object.entries(isObj(v?.items) ? v.items : {})) {
    if (!isObj(p) || !name.trim() || !num(p.pack_price_usd) || p.pack_price_usd <= 0 || p.pack_price_usd > MAX_PACK_PRICE
      || !num(p.pack_size) || p.pack_size <= 0 || typeof p.unit !== 'string' || !p.unit) continue;
    const conv = {};
    for (const [u, f] of Object.entries(isObj(p.conv) ? p.conv : {})) if (num(f) && f > 0) conv[u] = f;
    items[priceKey(name)] = { pack_price_usd: round2(p.pack_price_usd), pack_size: p.pack_size, unit: p.unit,
      pack: typeof p.pack === 'string' && p.pack ? p.pack : `${p.pack_size} ${p.unit}`, conv };
  }
  return { asOf: typeof v?.prices_as_of === 'string' ? v.prices_as_of : null, items };
}

// { ingredient: packPrice }. Anything that is not a sensible price is dropped.
export function cleanPriceOverrides(v) {
  const out = {};
  for (const [name, c] of Object.entries(isObj(v) ? v : {})) if (name.trim() && num(c) && c >= 0.01 && c <= MAX_PACK_PRICE) out[priceKey(name)] = round2(c);
  return out;
}

// '3.5' or '$3.50' -> 3.5. null when blank, zero, negative, or not a price.
export function parsePackPrice(text) {
  const t = String(text).trim().replace(/^\$/, '');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n >= 0.01 && n <= MAX_PACK_PRICE ? n : null;
}

// The table with the user's edits applied. Edits for unknown ingredients are ignored.
export function effectivePrices(table, overrides = {}) {
  const items = {};
  for (const [k, it] of Object.entries(table?.items || {})) {
    const o = overrides?.[k];
    items[k] = num(o) && o > 0 ? { ...it, pack_price_usd: o, edited: true } : { ...it, edited: false };
  }
  return items;
}

// How many pack units one `unit` is, or null when the pack cannot be measured in it.
export function unitFactor(item, unit) {
  if (unit === item.unit) return 1;
  return num(item.conv?.[unit]) ? item.conv[unit] : null;
}

// Cost of qty x unit of an ingredient, or null when it has no usable price.
export function ingredientCost(prices, name, qty, unit) {
  const it = prices?.[priceKey(name)];
  const f = it ? unitFactor(it, unit) : null;
  return f === null || !num(qty) ? null : Math.round(((qty * f * it.pack_price_usd) / it.pack_size) * 1e4) / 1e4;
}

// Cost of one serving from its ingredients, or null if any ingredient is unpriced.
export function mealCostFromIngredients(meal, prices) {
  const list = Array.isArray(meal?.ingredients) ? meal.ingredients : [];
  if (!list.length) return null;
  let sum = 0;
  for (const [name, qty, unit] of list) {
    const c = ingredientCost(prices, name, qty, unit);
    if (c === null) return null;
    sum += c;
  }
  return round2(sum);
}

// Library with each meal's cost taken from its ingredients. A meal with an unpriced ingredient keeps its hand-typed estimate.
export function applyPrices(library, prices) {
  return library.map((m) => {
    const c = mealCostFromIngredients(m, prices);
    return c === null ? { ...m, priced: false } : { ...m, est_cost_usd: c, priced: true };
  });
}

// Whole packs for a need (in pack units). Tiny float noise does not buy an extra pack.
export const packsFor = (need, packSize) => Math.max(1, Math.ceil(need / packSize - 1e-6));
