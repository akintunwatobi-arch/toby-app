import { load, save } from '../store.js';
import { dayKey } from '../dates.js';
import { h, card, empty } from '../ui.js';
import { DAY_NAMES, dayIndex, cleanMeals, mealsOn, dayTotal, last7Totals, pct, parseCal, shift } from './health-logic.js';
import { GOALS, ACTIVITY, FLOOR, cleanProfile, parseProfile, cleanGoal, resolveTarget, cleanBudget, parseMoney, cleanOverrides, budgetStatus,
  cleanLibrary, mealCost, cleanMealPlan, prunePlan, planTotals, judge, planDay, planGroceryWeek, allowedMeals, cleanExcluded, groceryList, dayProtein, parseGrams } from './meals-logic.js';
import { cleanPriceTable, cleanPriceOverrides, effectivePrices, applyPrices, parsePackPrice, priceKey } from './prices-logic.js';

const SAFETY = 'Estimates only, not medical advice. Talk to a doctor before big diet changes.';
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const money = (n) => `$${n.toFixed(2)}`;
const fmt = (n) => n.toLocaleString('en-US');
const seed = () => Math.floor(Math.random() * 2 ** 31);
const note = (text, cls = 't-note') => h('p', { class: cls, text });
const PRICE_NOTE = 'Walmart-style estimates, not live prices. Edit any price to match your store.';

let libPromise = null;
const getLibrary = () => (libPromise ||= fetch('data/meals.json').then((r) => (r.ok ? r.json() : [])).catch(() => []).then((l) => {
  const lib = cleanLibrary(l);
  if (!lib.length) libPromise = null; // try again next visit
  return lib;
}));

let pricePromise = null;
const getPrices = () => (pricePromise ||= fetch('data/prices.json').then((r) => (r.ok ? r.json() : null)).catch(() => null).then((p) => {
  const table = cleanPriceTable(p);
  if (!Object.keys(table.items).length) pricePromise = null; // try again next visit; meals fall back to their own estimates
  return table;
}));

const read = () => {
  const s = {
    day: dayKey(new Date()),
    profile: cleanProfile(load('profile', null)),
    goal: cleanGoal(load('goal', null)) || 'moderate',
    budget: cleanBudget(load('weeklyBudget', null)),
    plan: cleanMealPlan(load('mealPlan', {})),
    over: cleanOverrides(load('mealCostOverrides', {})),
    priceOv: cleanPriceOverrides(load('priceOverrides', {})),
    meals: cleanMeals(load('meals', {})),
    calGoal: load('calGoal', null),
    excluded: cleanExcluded(load('groceryExcluded', [])),
  };
  s.target = resolveTarget(s);
  return s;
};

const storePlans = (s, patch) => save('mealPlan', prunePlan({ ...s.plan, ...patch }, shift(s.day, -14)));

export function mealCards(workout = null) { // workout card sits after Budget & groceries
  const box = h('div');
  let raw = null; // meal library: null = loading, [] = failed
  let table = { asOf: null, items: {} }; // ingredient price table; empty = meals use their own estimates
  let profileOpen = false;
  let pricesOpen = false;
  const draw = () => {
    const s = read();
    s.prices = effectivePrices(table, s.priceOv);
    s.lib = raw && raw.length ? applyPrices(raw, s.prices) : raw;
    box.replaceChildren(profileCard(s), planCard(s), budgetCard(s), ...(workout ? [workout] : []), trackerCard(s));
    box.classList.add('m-still'); // the entrance animation plays once, not on every tap
  };

  // A single-meal price box. Blank resets to the rough estimate.
  const costBox = (s, meal, msg) => {
    const edited = meal.id in s.over;
    const input = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': `Price per serving for ${meal.name}`, value: mealCost(meal, s.over).toFixed(2) });
    input.addEventListener('change', () => {
      const t = input.value.trim();
      const next = { ...s.over };
      if (t === '') delete next[meal.id];
      else {
        const v = parseMoney(t);
        if (v === null || v > 500) { msg.textContent = 'Enter a price like 2.50, or clear it to reset'; return; }
        if (v === meal.est_cost_usd) delete next[meal.id]; else next[meal.id] = v;
      }
      save('mealCostOverrides', next); draw();
    });
    return h('label', { class: 'm-cost' }, h('span', { text: '$' }), input, edited ? h('span', { class: 't-tag', text: 'edited' }) : null);
  };

  function profileCard(s) {
    const p = s.profile;
    const t = s.target;
    const msg = h('p', { class: 't-dim t-tight', role: 'status' });
    let sex = p?.sex || '';
    let act = p?.activity || '';
    const field = (label, value, mode = 'numeric') => {
      const input = h('input', { type: 'text', inputmode: mode, 'aria-label': label, placeholder: label });
      input.value = value ?? '';
      return input;
    };
    const f = { age: field('Age', p?.age), ft: field('Feet', p?.ft), inch: field('Inches', p?.inch), lb: field('Weight (lb)', p?.lb, 'decimal') };
    const chips = (opts, cur, pick, label) => {
      const btns = opts.map(([v, l]) => h('button', { class: 't-chip', text: l, on: { click: () => { pick(v); mark(v); } } }));
      const mark = (v) => btns.forEach((b, i) => { const on = opts[i][0] === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      mark(cur);
      return h('div', { class: 't-chips', role: 'group', 'aria-label': label }, ...btns);
    };
    const save1 = h('button', { class: 't-primary', text: p ? 'Save profile' : 'Save and get my target', on: { click: () => {
      const r = parseProfile({ age: f.age.value, ft: f.ft.value, inch: f.inch.value, lb: f.lb.value, sex, activity: act });
      if (r.error) { msg.textContent = r.error; return; }
      save('profile', r.profile);
      if (!cleanGoal(load('goal', null))) save('goal', 'moderate');
      profileOpen = false; draw();
    } } });
    const form = h('div', {},
      h('h3', { text: 'Age and sex' }), h('div', { class: 't-row' }, f.age),
      chips([['male', 'Male'], ['female', 'Female']], sex, (v) => { sex = v; }, 'Sex'),
      h('h3', { text: 'Height' }), h('div', { class: 't-row' }, f.ft, f.inch),
      h('h3', { text: 'Weight' }), h('div', { class: 't-row' }, f.lb),
      h('h3', { text: 'Activity level' }),
      chips(Object.entries(ACTIVITY).map(([k, a]) => [k, a.label]), act, (v) => { act = v; }, 'Activity level'),
      note('Sedentary: desk job. Light: 1 to 3 workouts a week. Moderate: 3 to 5. Very active: 6 or more, or a physical job.', 't-dim t-tight'),
      save1, msg, note('Stored only on this phone.', 't-dim t-tight'));
    const details = h('details', { class: 't-details' }, h('summary', { text: p ? 'Edit profile' : 'Set up your profile' }), form);
    if (!p || profileOpen) details.open = true;
    details.addEventListener('toggle', () => { profileOpen = details.open; });

    const parts = [];
    if (p && t) {
      parts.push(
        h('div', { class: 't-chips m-goals', role: 'group', 'aria-label': 'Goal' }, ...Object.entries(GOALS).map(([k, g]) => h('button', {
          class: 't-chip' + (s.goal === k ? ' on' : ''), 'aria-pressed': String(s.goal === k), text: g.label, on: { click: () => { save('goal', k); draw(); } } }))),
        h('p', { class: 't-big', text: `${fmt(t.kcal)} kcal a day` }),
        note(`Protein ${t.protein} g · Carbs ${t.carbs} g · Fat ${t.fat} g`),
        note(`Maintenance is about ${fmt(t.maintenance)} kcal. ${{ lean: 'Get lean eats about 20% under that.', moderate: 'Moderate holds you at that level.', bulk: 'Bulking eats about 10% over that.' }[s.goal]}`, 't-dim t-tight'),
        t.floorApplied ? note(`That came out below the safe minimum, so your target is set to ${fmt(FLOOR[p.sex])} kcal.`, 't-best') : null);
    } else if (t) {
      parts.push(note(`Using your saved calorie goal of ${fmt(t.kcal)} kcal until you set up a profile.`, 't-dim t-tight'));
    }
    return card('Profile and goal', ...parts, details, note(SAFETY, 't-dim t-tight'));
  }

  function planCard(s) {
    const title = "Today's plan";
    const t = s.target;
    if (!t || t.source !== 'profile') return card(title, empty('Set up your profile above to get a meal plan.'));
    const lib = s.lib;
    if (lib === null) return card(title, empty('Loading meals...'));
    if (!lib.length) return card(title, empty("The meal list didn't load. Check your connection and reopen this tab."));
    const msg = h('p', { class: 't-dim t-tight', role: 'status' });
    const daily = s.budget ? s.budget / 7 : null;
    const items = s.plan[s.day];
    const build = () => {
      // Shuffle stays inside this week's groceries when they can still make a full day.
      const ok = allowedMeals(lib, s.excluded);
      const week = new Set(Array.from({ length: 7 }, (_, i) => s.plan[shift(s.day, i)] || []).flat().map((x) => x.id));
      const pick = (pool) => planDay({ library: pool, overrides: s.over, target: t, budget: daily, seed: seed() });
      const inWeek = pick(ok.filter((m) => week.has(m.id)));
      const r = inWeek && inWeek.calOk ? inWeek : pick(ok);
      if (r) storePlans(s, { [s.day]: r.items });
      draw();
    };
    const go = h('button', { class: 't-primary', text: items ? 'Shuffle' : 'Plan my day', on: { click: build } });
    const kids = [];
    const tot = items ? planTotals(items, lib, s.over) : null;
    if (tot && tot.lines.length) {
      const j = judge(tot, t, daily);
      const logged = (id) => mealsOn(s.meals, s.day).find((m) => m.ref === id);
      for (const l of tot.lines) {
        const ing = l.meal.ingredients.map(([n, q, u]) => `${n} ${Number((q * l.size).toFixed(2))} ${u}`).join(', ');
        const done = logged(l.meal.id);
        kids.push(h('div', { class: 'm-item' },
          h('span', { class: 'm-slot', text: l.meal.slot }),
          h('p', { class: 'm-name', text: l.meal.name + (l.size > 1 ? ' (x1.5)' : '') }),
          h('p', { class: 'm-meta', text: `${l.kcal} kcal · ${l.protein} g protein · ${money(l.cost)}` }),
          h('p', { class: 'm-ing', text: ing }),
          h('div', { class: 'm-actions' },
            h('button', { class: 'm-ate' + (done ? ' on' : ''), 'aria-pressed': String(!!done), text: done ? 'Logged' : 'Ate this', on: { click: () => {
              const all = cleanMeals(load('meals', {}));
              const list = all[s.day] || [];
              const next = done ? list.filter((m) => m.id !== done.id) : [...list, { id: newId(), ref: l.meal.id, name: l.meal.name + (l.size > 1 ? ' (x1.5)' : ''), cal: l.kcal, protein: l.protein }];
              save('meals', { ...all, [s.day]: next }); draw();
            } } }),
            costBox(s, l.meal, msg))));
      }
      const status = j.over > 0 ? `Over your daily budget by ${money(j.over)}. This is the cheapest close plan I found. A bigger budget or lower prices would help.`
        : !j.calOk ? `Calories are outside the 7% range of your target. Tap Shuffle to rebuild${tot.kcal > t.kcal * 1.07 || tot.kcal < t.kcal * 0.93 ? '. If it still misses, your target is outside what this meal list can build.' : '.'}`
          : !j.proteinOk ? `Protein is ${tot.protein} g, a bit under the ${Math.round(t.protein * 0.85)} g goal. This was the closest fit I found.`
            : `On target: calories within 7%, protein ${tot.protein} g${daily ? ', inside your daily budget' : ''}.`;
      kids.push(
        h('p', { class: 't-big', text: `${fmt(tot.kcal)} / ${fmt(t.kcal)} kcal` }),
        note(`Protein ${tot.protein} g of ${t.protein} g · Cost ${money(tot.cost)}${daily ? ` of ${money(daily)} a day` : ''}`),
        note(status, j.over > 0 || !j.calOk ? 't-best' : 't-dim t-tight'));
    } else kids.push(empty(`Build a day of meals around ${fmt(t.kcal)} kcal.`));
    kids.push(go, msg, note(`${PRICE_NOTE} The box is the price of one serving: edit it, or clear it to reset.`, 't-dim t-tight'));
    return card(title, ...kids);
  }

  // A pack-price box for one ingredient. Blank resets to the table price.
  const packBox = (s, key, it, msg) => {
    const input = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': `Pack price for ${key}`, value: it.pack_price_usd.toFixed(2) });
    input.addEventListener('change', () => {
      const text = input.value.trim();
      const next = { ...s.priceOv };
      if (text === '') delete next[key];
      else {
        const v = parsePackPrice(text);
        if (v === null) { msg.textContent = 'Enter a price like 3.49, or clear it to reset'; return; }
        if (v === table.items[key].pack_price_usd) delete next[key]; else next[key] = v;
      }
      save('priceOverrides', next); draw();
    });
    return h('label', { class: 'm-cost' }, h('span', { text: '$' }), input, it.edited ? h('span', { class: 't-tag', text: 'edited' }) : null);
  };

  function budgetCard(s) {
    const title = 'Budget & groceries';
    const lib = s.lib;
    const t = s.target;
    const ready = t && t.source === 'profile' && lib && lib.length;
    const msg = h('p', { class: 't-dim t-tight', role: 'status' });
    const bIn = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'Weekly food budget in dollars', placeholder: 'Weekly food budget ($)' });
    bIn.value = s.budget ? String(s.budget) : '';
    const setB = h('button', { text: 'Set', on: { click: () => {
      const text = bIn.value.trim();
      if (text === '') { save('weeklyBudget', null); draw(); return; }
      const v = parseMoney(text);
      if (v === null || v <= 0) { msg.textContent = 'Enter an amount like 70, or clear it for no budget'; return; }
      save('weeklyBudget', v); draw();
    } } });
    const priced = Object.keys(table.items).length > 0;
    const kids = [h('div', { class: 't-row' }, bIn, setB), note(s.budget ? `Budget: ${money(s.budget)} a week, about ${money(s.budget / 7)} a day.` : 'No budget set, so plans can cost whatever they cost.', 't-dim t-tight'),
      note(priced ? `${PRICE_NOTE}${table.asOf ? ` Prices as of ${table.asOf}.` : ''}` : "The price list didn't load, so meals use their own rough estimates.", 't-dim t-tight')];
    if (!ready) {
      kids.push(empty('Set up your profile to plan a week.'), msg);
      return card(title, ...kids);
    }
    const days = Array.from({ length: 7 }, (_, i) => shift(s.day, i));
    const buildWeek = (excluded) => {
      const w = planGroceryWeek({ library: lib, prices: priced ? s.prices : null, overrides: s.over, target: t, weeklyBudget: s.budget, seed: seed(), days, excluded });
      if (!w) { msg.textContent = 'Not enough meals left to fill a week without that. Add something back.'; return; }
      save('groceryExcluded', excluded);
      storePlans(s, Object.fromEntries(w.days.map((d) => [d.day, d.items])));
      draw();
    };
    const planned = days.filter((d) => s.plan[d]);
    kids.push(h('button', { class: 't-primary', text: planned.length ? 'New week of groceries' : "Build my week's groceries", on: { click: () => buildWeek(s.excluded) } }));
    if (planned.length) {
      const tots = planned.map((d) => ({ d, ...planTotals(s.plan[d], lib, s.over) }));
      const g = groceryList(planned.map((d) => s.plan[d]), lib, s.over, priced ? s.prices : null);
      const st = budgetStatus(g.total, s.budget);
      kids.push(h('h3', { text: planned.length === 7 ? 'Groceries for this week' : `Groceries for ${planned.length} planned ${planned.length === 1 ? 'day' : 'days'}` }),
        h('p', { class: 't-big', text: st.budget ? `${money(st.spent)} / ${money(st.budget)}` : money(st.spent) }),
        st.budget ? h('div', { class: 't-bar', role: 'img', 'aria-label': `${st.pct} percent of weekly budget` }, h('div', { class: 't-barfill', style: `width:${st.pct}%` })) : '',
        note(st.budget
          ? (st.over > 0 ? `This shopping list is ${money(st.over)} over budget. It is the cheapest week I found. Remove a pricey item, raise the budget, or edit prices.` : `${money(st.left)} left in the budget. Estimated.`)
          : 'Estimated shopping total.', st.over > 0 ? 't-best' : 't-dim t-tight'),
        ...g.lines.map((l) => h('div', { class: 't-item' },
          h('span', { class: 't-grow', text: l.packs ? `Buy ${l.packs} x ${l.pack} ${l.name} · ${money(l.cost)}` : `${Number(l.qty.toFixed(2))} ${l.unit} ${l.name}` }),
          h('button', { class: 't-del', text: '✕', 'aria-label': `Don't buy ${l.name}`, on: { click: () => buildWeek(cleanExcluded([...s.excluded, l.name])) } }))),
        note(`Tap ✕ on anything you don't want and the week is rebuilt without it.${priced ? ` Your meals use about ${money(g.mealsCost)} of this; the rest is left over.` : ''}${g.unpriced ? ` ${g.unpriced} item${g.unpriced === 1 ? ' has' : 's have'} no price and ${g.unpriced === 1 ? "isn't" : "aren't"} counted.` : ''}`, 't-dim t-tight'));
      kids.push(h('details', { class: 't-details' }, h('summary', { text: 'Meals from these groceries' }),
        ...tots.map((x) => h('div', { class: 'm-day' },
          h('p', { class: 'm-meta' }, h('strong', { text: x.d === s.day ? 'Today' : DAY_NAMES[dayIndex(x.d)] }), h('span', { text: ` ${fmt(x.kcal)} kcal · ${x.protein} g protein` })),
          ...x.lines.map((l) => note(`${l.meal.slot}: ${l.meal.name}${l.size > 1 ? ' (x1.5)' : ''}`, 'm-ing'))))));
      const keys = g.lines.filter((l) => l.packs && s.prices[priceKey(l.name)]).map((l) => priceKey(l.name));
      const used = [...new Map(tots.flatMap((x) => x.lines).map((l) => [l.meal.id, l.meal])).values()];
      kids.push(editPrices(s, keys, used, msg));
    } else {
      kids.push(empty('One shopping list for 7 days, and every meal is made from it.'));
      kids.push(editPrices(s, Object.keys(s.prices).sort(), [], msg));
    }
    if (s.excluded.length) kids.push(h('h3', { text: 'Not buying (tap to add back)' }),
      h('div', { class: 't-chips' }, ...s.excluded.map((k) => h('button', { class: 't-chip', text: `${k} +`, on: { click: () => buildWeek(s.excluded.filter((x) => x !== k)) } }))));
    kids.push(msg);
    return card(title, ...kids);
  }

  function editPrices(s, keys, meals, msg) {
    const rows = keys.map((k) => h('div', { class: 'm-price' }, h('span', { class: 't-grow', text: `${k} (${s.prices[k].pack})` }), packBox(s, k, s.prices[k], msg)));
    const det = h('details', { class: 't-details' }, h('summary', { text: 'Edit prices' }),
      rows.length ? note('Price of one pack at your store. Clear a box to go back to the estimate.', 't-dim t-tight') : empty('No ingredient prices loaded.'),
      ...rows,
      ...(meals.length ? [h('h3', { text: 'Whole meals' }), note('A price for one serving. It replaces the ingredient math for that meal. Clear it to reset.', 't-dim t-tight'),
        ...meals.map((m) => h('div', { class: 'm-price' }, h('span', { class: 't-grow', text: m.name }), costBox(s, m, msg)))] : []));
    det.open = pricesOpen; // stays open while you edit several prices
    det.addEventListener('toggle', () => { pricesOpen = det.open; });
    return det;
  }

  function trackerCard(s) {
    const t = s.target;
    const day = s.day;
    const goal = t ? t.kcal : null;
    const list = mealsOn(s.meals, day);
    const total = dayTotal(s.meals, day);
    const prot = dayProtein(s.meals, day);
    const msg = h('p', { class: 't-dim t-tight', role: 'status' });
    const name = h('input', { type: 'text', 'aria-label': 'Meal name', placeholder: 'What did you eat?' });
    const cal = h('input', { type: 'text', inputmode: 'numeric', 'aria-label': 'Calories', placeholder: 'Calories' });
    const gr = h('input', { type: 'text', inputmode: 'numeric', 'aria-label': 'Protein in grams, optional', placeholder: 'Protein g' });
    const add = h('button', { text: 'Add', on: { click: () => {
      const c = parseCal(cal.value);
      const g = parseGrams(gr.value);
      if (!name.value.trim() || c === null) { msg.textContent = 'Enter a meal name and calories (whole number)'; return; }
      if (!g.ok) { msg.textContent = 'Protein should be a whole number of grams, or blank'; return; }
      const all = s.meals;
      const entry = { id: newId(), name: name.value.trim().slice(0, 60), cal: c };
      if (g.value !== null) entry.protein = g.value;
      save('meals', { ...all, [day]: [...(all[day] || []), entry] });
      draw();
    } } });
    const del = (m) => h('button', { class: 't-del', text: '✕', 'aria-label': `Delete ${m.name}`, on: { click: () => {
      save('meals', { ...s.meals, [day]: (s.meals[day] || []).filter((x) => x.id !== m.id) }); draw();
    } } });
    const cols = last7Totals(s.meals, day);
    const max = Math.max(goal || 0, ...cols.map((c) => c.total), 1);
    return card('Calorie tracker',
      h('p', { class: 't-big', text: goal ? `${fmt(total)} / ${fmt(goal)} kcal` : `${fmt(total)} kcal` }),
      goal ? h('div', { class: 't-bar', role: 'img', 'aria-label': `${pct(total, goal)} percent of target` }, h('div', { class: 't-barfill', style: `width:${pct(total, goal)}%` })) : empty('Set up your profile to see a target and progress bar.'),
      prot || t?.protein ? note(`Protein ${prot} g${t?.protein ? ` of ${t.protein} g` : ''}`) : null,
      ...(list.length ? list.map((m) => h('div', { class: 't-item' }, h('span', { class: 't-grow', text: `${m.name}: ${m.cal} kcal${m.protein ? ` · ${m.protein} g protein` : ''}` }), del(m))) : [empty('Nothing logged today.')]),
      h('h3', { text: 'Log something else' }),
      h('div', { class: 't-row' }, name),
      h('div', { class: 't-row' }, cal, gr, add), msg,
      h('h3', { text: 'Last 7 days' }),
      h('div', { class: 't-mood7' }, ...cols.map((c) => h('div', { class: 't-mcol', role: 'img', 'aria-label': `${c.day}: ${c.total} calories` },
        h('div', { class: 't-mtrack' }, c.total ? h('div', { class: 't-mbar', style: `height:${Math.max(4, Math.round((c.total / max) * 100))}%` }) : null),
        h('span', { class: 't-dim', text: c.letter })))),
      note(SAFETY, 't-dim t-tight'));
  }

  draw();
  Promise.all([getLibrary(), getPrices()]).then(([l, p]) => { raw = l; table = p; if (box.isConnected) draw(); });
  return box;
}
