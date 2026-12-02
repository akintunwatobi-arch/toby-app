import { load, save } from '../store.js';
import { h, card, empty } from '../ui.js';
import { formatMoney, parseAmount, goalPercent, formatChange, cleanMoney } from './money-logic.js';

const getMoney = () => cleanMoney(load('money', null));
const setMoney = (patch) => save('money', { ...getMoney(), ...patch });

async function getJson(url, cacheKey) {
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const v = await r.json();
    if (cacheKey) save(cacheKey, v);
    return v;
  } catch {
    return cacheKey ? load(cacheKey, null) : null;
  }
}

function watchRow(w, quote) {
  const hasQuote = quote && typeof quote.price === 'number';
  const change = hasQuote ? formatChange(quote.changePct) : '';
  const dir = hasQuote && quote.changePct > 0 ? 'up' : hasQuote && quote.changePct < 0 ? 'down' : '';
  return h('div', { class: 't-watch' },
    h('div', { class: 't-item' },
      h('div', { class: 't-grow' }, h('strong', { text: w.symbol }), h('span', { class: 't-dim t-tight', text: ' ' + w.name })),
      h('div', { class: 't-quote' },
        h('span', { text: hasQuote ? formatMoney(quote.price) : 'no quote' }),
        change ? h('span', { class: 't-chg ' + dir, text: change }) : null)),
    h('p', { class: 't-dim t-tight t-why', text: w.why }));
}

function watchlistSection(box) {
  const draw = (wl, feed) => {
    const quotes = Array.isArray(feed?.quotes) ? feed.quotes : [];
    const items = Array.isArray(wl?.items) ? wl.items.filter((w) => w && typeof w.symbol === 'string') : [];
    box.replaceChildren(card(typeof wl?.label === 'string' ? wl.label : 'Watchlist, not advice',
      ...(items.length ? items.map((w) => watchRow(w, quotes.find((q) => q && q.symbol === w.symbol))) : [empty('Watchlist not loaded yet.')])));
  };
  draw(load('watchlistCache', null), load('feedCache', null));
  Promise.all([getJson('data/watchlist.json', 'watchlistCache'), getJson('data/feed.json', 'feedCache')]).then(([wl, feed]) => draw(wl, feed));
}

function field(label, placeholder, value, mode = 'decimal') {
  const input = h('input', { type: 'text', inputmode: mode, placeholder, 'aria-label': label });
  if (value !== undefined && value !== null) input.value = value;
  return input;
}

function netWorthSection(redraw) {
  const nw = getMoney().netWorth;
  const input = field('Net worth in dollars', 'e.g. 12,500', nw ?? '');
  const msg = h('p', { class: 't-dim t-tight', role: 'status' });
  const saveBtn = h('button', { text: 'Save', on: { click: () => {
    const n = parseAmount(input.value);
    if (n === null) { msg.textContent = 'Enter a number like 12,500 (no negatives).'; return; }
    setMoney({ netWorth: n }); redraw();
  } } });
  return card('Net worth', h('p', { class: 't-big', text: nw === null ? 'Not set' : formatMoney(nw) }), h('div', { class: 't-row' }, input, saveBtn), msg);
}

function goalSection(redraw) {
  const g = getMoney().goal;
  const name = field('Goal name', 'Goal name (e.g. New laptop)', g?.name ?? '', 'text');
  const target = field('Target amount', 'Target (e.g. 1,500)', g?.target ?? '');
  const saved = field('Saved so far', 'Saved so far', g?.saved ?? '');
  const msg = h('p', { class: 't-dim t-tight', role: 'status' });
  const saveBtn = h('button', { class: 't-primary', text: g ? 'Update goal' : 'Save goal', on: { click: () => {
    const t = parseAmount(target.value);
    const s = saved.value.trim() === '' ? 0 : parseAmount(saved.value);
    if (!name.value.trim() || t === null || t <= 0 || s === null) { msg.textContent = 'Add a name, a target above 0, and a saved amount (numbers only).'; return; }
    setMoney({ goal: { name: name.value.trim(), target: t, saved: s } }); redraw();
  } } });
  const clear = g ? h('button', { class: 't-quiet', text: 'Clear goal', on: { click: () => { setMoney({ goal: null }); redraw(); } } }) : null;
  const pct = g ? Math.round(goalPercent(g.saved, g.target)) : 0;
  const bar = g && h('div', { class: 't-bar', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': `${g.name} progress` },
    h('div', { class: 't-barfill', style: `width:${pct}%` }));
  return card('Savings goal',
    g ? h('p', { class: 't-top', text: g.name }) : empty('No goal yet. Add one below.'),
    bar, g ? h('p', { class: 't-dim', text: `${formatMoney(g.saved)} of ${formatMoney(g.target)} (${pct}%)` }) : null,
    name, h('div', { class: 't-row' }, target, saved), saveBtn, clear, msg);
}

export default function render(root) {
  const wl = h('div');
  const mine = h('div');
  const redraw = () => mine.replaceChildren(netWorthSection(redraw), goalSection(redraw));
  watchlistSection(wl);
  redraw();
  root.append(h('div', { class: 'today' }, h('h1', { text: 'Money' }), wl, mine));
}
