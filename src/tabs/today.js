import { load, save } from '../store.js';
import { dayKey, greeting } from '../dates.js';
import { todayVerse, todayQuote, loadLists } from '../daily.js';
import { fetchNow } from '../weather.js';
import { h, card, empty, addRow } from '../ui.js';
import { asArray, asObject, isObj } from '../guards.js';
import { backupDue, backupData } from '../backup.js';
import { syncWorkout, habitToggled } from '../workout-sync.js';
import { goTo } from '../app.js';
import { cleanLog, workoutStreak, cleanMeals, dayTotal, shift } from './health-logic.js';
import { cleanProfile, cleanGoal, resolveTarget, cleanBudget, cleanMealPlan, cleanOverrides, cleanLibrary } from './meals-logic.js';
import { cleanPriceTable, cleanPriceOverrides, effectivePrices, applyPrices } from './prices-logic.js';
import { nextUp, weekDots, sparkPoints, workoutTrend, calLeft, moneyLeft, dayChanged, focusLeft, dropTaskFromTop3, dropHabitFromDone, pickTop3, sortTasks, openToday, defaultHabits, habitStreak, summary } from './today-logic.js';

const FOCUS_MS = 25 * 60 * 1000;
const MOODS = ['😞', '😕', '😐', '🙂', '😄'];

const today = () => dayKey(new Date());
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

// ---- tasks (shared state) ----
const getTasks = () => asArray(load('tasks', []), (t) => isObj(t) && typeof t.id === 'string' && typeof t.text === 'string');
const getHabitDone = () => Object.fromEntries(Object.entries(asObject(load('habitDone', {}))).filter(([, v]) => Array.isArray(v)));
const getTop3 = () => { const t = load('top3', null); return isObj(t) && Array.isArray(t.ids) ? t : null; };
const getMood = () => asObject(load('mood', {}));
function addTask(text) { save('tasks', [...getTasks(), { id: newId(), text, done: false, day: today() }]); }
function toggleTask(id) { save('tasks', getTasks().map((t) => (t.id === id ? { ...t, done: !t.done } : t))); }
function deleteTask(id) {
  save('tasks', getTasks().filter((t) => t.id !== id));
  save('top3', dropTaskFromTop3(getTop3(), id));
}
function deleteHabit(id) {
  save('habits', getHabits().filter((x) => x.id !== id));
  save('habitDone', dropHabitFromDone(getHabitDone(), id));
}

// ---- sections: each returns an element and redraws itself via ctx.refresh ----
const TZ = 'America/Indiana/Indianapolis';
const getLog = () => cleanLog(load('workoutLog', {}));
const fmt = (n) => n.toLocaleString('en-US');
// Trusted static markup only (numbers we computed), so innerHTML is safe here.
const svg = (markup) => { const t = document.createElement('template'); t.innerHTML = markup; return t.content.firstElementChild; };
const WX_ICON = [[/thunder/i, '⛈️'], [/snow/i, '❄️'], [/rain|drizzle|shower/i, '🌧️'], [/fog/i, '🌫️'], [/overcast/i, '☁️'], [/partly/i, '⛅'], [/mostly/i, '🌤️'], [/clear/i, '☀️']];

// One line chip like "38°F  Cloudy · Indianapolis".
function weatherChip(w) {
  if (!w) return h('div', { class: 'td-wx' }, h('span', { text: 'No weather yet. It loads when you are online.' }));
  const icon = (WX_ICON.find(([re]) => re.test(w.summary)) || [0, '🌡️'])[1];
  return h('div', { class: 'td-wx' }, h('span', { class: 'td-wxi', text: icon }), h('b', { text: `${w.tempF}°F` }),
    h('span', { text: `${w.summary} · Indianapolis${w.rainSoon ? ' · rain soon' : ''}${w.stale ? ' · offline' : ''}` }));
}

function panel(title, quote, cite) {
  return h('div', { class: 'td-vq' }, h('h3', { text: title }), h('p', { text: quote }), h('span', { text: cite }));
}

// One glass header: greeting, date, streak, weather, plus the verse and quote of the day.
function headSection(st, ctx) {
  const now = new Date();
  const [hi, name = ''] = greeting(now).split(', ');
  const date = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: TZ });
  const day = today();
  const n = workoutStreak(getLog(), day);
  const v = st.lists && todayVerse(day, st.lists.verses);
  const q = st.lists && todayQuote(day, st.lists.quotes);
  const panels = !st.lists ? [panel('Verse of the day', 'Loading…', '')]
    : (!v && !q) ? [panel('Daily', 'Your verse and quote show up here.', '')]
      : [v && panel('Verse of the day', `“${v.text}”`, v.ref), q && panel('Quote', `“${q.text}”`, q.author)];
  return h('header', { class: 'glass td-top' + (ctx.still ? ' still' : ' rise') },
    h('div', { class: 'td-tl' },
      h('div', { class: 'td-row1' }, h('h1', { class: 'hi' }, `${hi}, `, h('br'), name), h('div', { class: 'td-pill', text: n > 0 ? `🔥 ${n} day streak` : '🔥 No streak yet' })),
      h('p', { class: 'td-sub', text: date }), weatherChip(st.w)),
    h('div', { class: 'td-tr' }, ...panels));
}

function askSection() {
  const link = (href, text) => h('a', { class: 't-link', href, target: '_blank', rel: 'noopener noreferrer', text });
  return card('Ask', h('p', { class: 't-dim t-tight', text: 'Ask anything. Opens the app in your browser.' }),
    h('div', { class: 't-row' }, link('https://claude.ai/new', 'Claude'), link('https://chatgpt.com/', 'ChatGPT'), link('https://gemini.google.com/app', 'Gemini')));
}

function backupSection() {
  if (!backupDue(load('lastBackupAt', null), new Date(), backupData())) return h('div');
  return card('Download a backup',
    h('p', { class: 't-dim t-tight', text: 'Your data only lives on this phone. Save a copy now.' }),
    h('button', { class: 't-primary', text: 'Go to backup', on: { click: () => goTo('me', 'backup') } }));
}

async function loadReminders() {
  try { const m = await import('./calendar-logic.js'); return asArray(m.dueReminders(m.loadEvents(), new Date())); } catch { return []; }
}

// Meal library with prices applied, same as the Health budget card, so "money left" matches it.
async function loadMoneyLib() {
  try {
    const [m, p] = await Promise.all([fetch('data/meals.json').then((r) => (r.ok ? r.json() : [])), fetch('data/prices.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
    const lib = cleanLibrary(m);
    return lib.length ? applyPrices(lib, effectivePrices(cleanPriceTable(p), cleanPriceOverrides(load('priceOverrides', {})))) : [];
  } catch { return []; }
}

function bannerSection(st) {
  if (!st.reminders.length) return h('div', { hidden: '' });
  return h('section', { class: 'glass td-banner' }, h('b', { text: 'Reminders' }),
    ...st.reminders.map((r) => h('span', { text: `${r.title} ${r.when}${r.when === 'today' && r.time ? ' ' + r.time : ''}` })));
}

function heroSection(ctx, st, focus) {
  const day = today();
  const tasks = getTasks();
  const nx = nextUp({ tasks, top3: getTop3(), day });
  const s = summary({ tasks, habits: getHabits(), habitDone: getHabitDone(), mood: getMood(), day });
  const off = Math.round(157 * (1 - (s.habitsTotal ? s.habitsDone / s.habitsTotal : 0)));
  const go = h('button', { class: 'td-go', text: 'Start 25-min focus', on: { click: () => { focus.start(); focus.scrollIntoView({ block: 'center', behavior: 'smooth' }); } } });
  const evs = [...st.reminders.filter((r) => r.when === 'today').map((r) => ({ b: r.time || 'Today', t: r.title })),
    ...openToday(tasks, day).map((t) => ({ b: 'To do', t: t.text }))].slice(0, 2);
  const month = new Date().toLocaleDateString('en-US', { month: 'long', timeZone: TZ });
  return h('div', { class: 'td-grid' + (ctx.still ? ' still' : ' rise'), style: 'animation-delay:.08s' },
    h('div', { class: 'td-hero' }, h('span', { class: 'td-tag', text: 'Next up' }), h('h2', { text: nx.text }), h('p', { text: nx.sub }),
      h('div', { class: 'td-ringbox' }, svg(`<svg class="td-ring" viewBox="0 0 60 60" style="--off:${off}"><circle class="bg" cx="30" cy="30" r="25"/><circle class="fg" cx="30" cy="30" r="25"/></svg>`),
        h('div', { class: 'td-rt' }, h('b', { text: `${s.habitsDone} / ${s.habitsTotal}` }), 'habits done')),
      go),
    h('div', { class: 'glass td-date' }, h('div', { class: 'n', text: String(Number(day.slice(8))) }), h('div', { class: 'm', text: `${month} · today` }),
      ...evs.map((e) => h('div', { class: 'td-ev' }, h('b', { text: e.b }), e.t))));
}

// Four stat tiles from real data. A tile with nothing to show gets the dashed "set it" state.
function tilesSection(ctx, st) {
  const day = today();
  const log = getLog();
  const trend = workoutTrend(log, day);
  const emptyTile = (title, hint) => h('div', { class: 'glass td-tile empty', role: 'button', tabindex: '0', 'aria-label': title, on: { click: () => goTo('health') } },
    h('div', { class: 'big sg', text: title }), h('div', { class: 'lbl', text: hint }));
  const barTile = (big, lbl, pct) => h('div', { class: 'glass td-tile' }, h('div', { class: 'big', text: big }), h('div', { class: 'lbl', text: lbl }),
    pct === null ? null : h('div', { class: 'td-bar' }, h('i', { style: `--w:${pct}%` })));

  const streakTile = h('div', { class: 'glass td-tile solid' }, h('span', { class: 'td-badge', text: `${trend[trend.length - 1]} in 7 days` }),
    h('div', { class: 'big', text: String(workoutStreak(log, day)) }), h('div', { class: 'lbl', text: 'Workout streak' }),
    svg(`<svg viewBox="0 0 100 22"><polyline points="${sparkPoints(trend)}" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></svg>`));

  const target = resolveTarget({ profile: load('profile', null), goal: cleanGoal(load('goal', null)) || 'moderate', calGoal: load('calGoal', null) });
  const cl = target ? calLeft(target.kcal, dayTotal(cleanMeals(load('meals', {})), day)) : null;
  const calTile = cl ? barTile(fmt(cl.over > 0 ? -cl.over : cl.left), cl.over > 0 ? 'Calories over' : 'Calories left', cl.pct) : emptyTile('Set goal', 'Shows calories left once set');

  const tasks = getTasks();
  const s = summary({ tasks, habits: [], habitDone: {}, mood: {}, day });
  const taskTile = barTile(String(tasks.filter((t) => !t.done).length), 'Tasks open', s.tasksTotal ? Math.round((s.tasksDone / s.tasksTotal) * 100) : null);

  const budget = cleanBudget(load('weeklyBudget', null));
  const days = Array.from({ length: 7 }, (_, i) => shift(day, i));
  const m = budget === null ? null : moneyLeft({ budget, plan: cleanMealPlan(load('mealPlan', {})), lib: st.lib, over: cleanOverrides(load('mealCostOverrides', {})), days });
  const moneyTile = m ? barTile(`${m.over > 0 ? '-' : ''}$${Math.round(m.over > 0 ? m.over : m.left)}`, m.over > 0 ? 'Over budget' : 'Money left this week', m.pct) : emptyTile('Set budget', 'Shows money left once set');

  return h('div', { class: 'td-tiles' + (ctx.still ? ' still' : ' rise'), style: 'animation-delay:.16s' }, streakTile, calTile, taskTile, moneyTile);
}

// Mon..Sun with a red dot on days a workout was logged. (No "posted video" dot: videos store no posted date.)
function weekSection() {
  const days = weekDots({ today: today(), workoutLog: load('workoutLog', {}) });
  return h('section', { class: 't-card' }, h('h2', { text: 'This week' }),
    h('div', { class: 'td-week' }, ...days.map((d) => h('div', { class: d.isToday ? 'now' : '' }, h('small', { text: d.label }), String(d.date),
      h('span', { class: 'td-dots' }, d.workout ? h('i', { class: 'td-dot' }) : null)))),
    h('p', { class: 'td-legend' }, h('i', { class: 'td-dot' }), 'Workout done'));
}

function planPanel(ctx) {
  const picked = new Set();
  const list = h('div');
  const draw = () => {
    list.replaceChildren();
    const open = openToday(getTasks(), today());
    if (!open.length) list.append(empty('No open tasks yet. Add one below.'));
    for (const t of open) {
      const box = h('input', { type: 'checkbox' });
      box.checked = picked.has(t.id);
      box.disabled = !box.checked && picked.size >= 3;
      box.addEventListener('change', () => { box.checked ? picked.add(t.id) : picked.delete(t.id); draw(); });
      list.append(h('label', { class: 't-item' }, box, h('span', { text: t.text })));
    }
  };
  draw();
  const save3 = () => { save('top3', { day: today(), ids: pickTop3([...picked]) }); ctx.refresh('plan'); };
  return h('div', {}, h('p', { class: 't-dim', text: 'Pick up to 3 things that matter most today.' }), list,
    addRow('Add a task', 'Add', (v) => { addTask(v); ctx.refresh('tasks'); draw(); }),
    h('button', { class: 't-primary', text: 'Save my top 3', on: { click: save3 } }));
}

function planSection(ctx) {
  const wrap = card('Morning plan');
  const top = getTop3();
  const tasks = getTasks();
  const ids = top && top.day === today() ? top.ids : [];
  const pinned = ids.map((id) => tasks.find((t) => t.id === id)).filter(Boolean);
  if (pinned.length) {
    wrap.append(...pinned.map((t, i) => h('p', { class: 't-top' + (t.done ? ' done' : ''), text: `${i + 1}. ${t.text}` })));
  }
  const body = h('div');
  const open = () => body.replaceChildren(planPanel(ctx));
  wrap.append(body, h('button', { class: 't-primary', text: pinned.length ? 'Change my top 3' : 'Plan my day', on: { click: open } }));
  if (!pinned.length) wrap.insertBefore(empty('Take 2 minutes to pick your top 3 for today.'), body);
  return wrap;
}

function taskRow(ctx, t) {
  const box = h('input', { type: 'checkbox', 'aria-label': 'Done' });
  box.checked = t.done;
  box.addEventListener('change', () => { toggleTask(t.id); ctx.refresh('tasks', 'plan', 'wrap'); });
  const del = h('button', { class: 't-del', text: '✕', 'aria-label': 'Delete task', on: { click: () => { deleteTask(t.id); ctx.refresh('tasks', 'plan', 'wrap'); } } });
  return h('div', { class: 't-item' + (t.done ? ' done' : '') }, h('label', {}, box, h('span', { text: t.text })), del);
}

function tasksSection(ctx) {
  const tasks = sortTasks(getTasks().filter((t) => !t.done || t.day === today()));
  const done = tasks.filter((t) => t.done).length;
  return h('section', { class: 't-card' }, h('h2', {}, 'Tasks', h('span', { class: 'td-cnt', text: `${done} of ${tasks.length} done` })),
    addRow('Add a task (e.g. water plants)', 'Add', (v) => { addTask(v); ctx.refresh('tasks', 'plan', 'wrap'); }),
    tasks.length ? h('div', {}, ...tasks.map((t) => taskRow(ctx, t))) : empty('No tasks yet. Add your first one above.'));
}

function getHabits() {
  const raw = load('habits', null);
  if (!Array.isArray(raw)) { const hs = defaultHabits(); save('habits', hs); return hs; }
  return asArray(raw, (x) => isObj(x) && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.when === 'string');
}

function toggleHabit(id) {
  const hd = getHabitDone();
  const set = new Set(hd[today()] || []);
  set.has(id) ? set.delete(id) : set.add(id);
  save('habitDone', { ...hd, [today()]: [...set] });
  habitToggled(id, today(), set.has(id));
}

function habitRow(ctx, hb, hd) {
  const done = (hd[today()] || []).includes(hb.id);
  const n = habitStreak(hb.id, hd, today());
  const tap = h('button', { class: 't-habit' + (done ? ' on' : ''), 'aria-pressed': String(done),
    on: { click: () => { toggleHabit(hb.id); ctx.refresh('habits', 'wrap'); } } },
  h('span', { text: (done ? '✓ ' : '○ ') + hb.name }), h('span', { class: 't-streak', text: `🔥 ${n}` }));
  const del = h('button', { class: 't-del', text: '✕', 'aria-label': 'Delete habit', on: { click: () => { deleteHabit(hb.id); ctx.refresh('habits', 'wrap'); } } });
  return h('div', { class: 't-item' }, tap, del);
}

function habitsSection(ctx) {
  const hs = getHabits();
  const hd = getHabitDone();
  const group = (when, title) => {
    const mine = hs.filter((x) => x.when === when);
    return h('div', {}, h('h3', { text: title }), ...(mine.length ? mine.map((x) => habitRow(ctx, x, hd)) : [empty('None yet.')]));
  };
  const adder = (when) => addRow(`Add ${when} habit`, 'Add', (v) => { save('habits', [...getHabits(), { id: newId(), name: v, when }]); ctx.refresh('habits', 'wrap'); });
  return card('Habits', group('morning', 'Morning'), adder('morning'), group('evening', 'Evening'), adder('evening'));
}

// ---- focus timer: Date-based so throttled tabs do not drift ----
function focusSection() {
  const st = load('focus', null) || { left: FOCUS_MS };
  let timer = null;
  const view = h('p', { class: 't-time', 'aria-live': 'off' });
  const left = () => focusLeft(st, Date.now(), FOCUS_MS);
  const fmt = (ms) => { const s = Math.ceil(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const persist = () => save('focus', st.endAt ? { endAt: st.endAt } : { left: st.left });
  const tick = () => {
    view.textContent = fmt(left());
    if (st.endAt && left() === 0) { stop(); st.endAt = 0; st.left = FOCUS_MS; persist(); view.textContent = 'Done! Nice work'; navigator.vibrate?.(300); }
  };
  const stop = () => { clearInterval(timer); timer = null; };
  const run = () => { if (!timer) timer = setInterval(() => (view.isConnected ? tick() : stop()), 250); };
  const start = () => { if (!st.endAt) { st.endAt = Date.now() + (st.left || FOCUS_MS); persist(); } run(); tick(); };
  const pause = () => { if (st.endAt) { st.left = left(); st.endAt = 0; persist(); } stop(); tick(); };
  const reset = () => { stop(); st.endAt = 0; st.left = FOCUS_MS; persist(); tick(); };
  if (st.endAt) run();
  tick();
  return Object.assign(card('Focus (25 min)', view, h('div', { class: 't-row' },
    h('button', { text: 'Start', on: { click: start } }), h('button', { text: 'Pause', on: { click: pause } }),
    h('button', { text: 'Reset', on: { click: reset } }))), { start });
}

function moodSection() {
  const mood = getMood();
  const cur = mood[today()] || {};
  const set = (patch) => save('mood', { ...getMood(), [today()]: { ...(getMood()[today()] || {}), ...patch } });
  const btns = MOODS.map((e, i) => h('button', { class: 't-mood' + (cur.score === i + 1 ? ' on' : ''), text: e, 'aria-label': `Mood ${i + 1} of 5`,
    on: { click: () => { set({ score: i + 1 }); btns.forEach((b, j) => b.classList.toggle('on', i === j)); } } }));
  const note = h('input', { type: 'text', placeholder: 'One line about today', value: cur.note || '', 'aria-label': 'One line about today' });
  note.addEventListener('change', () => set({ note: note.value.trim() }));
  return card('How are you feeling?', h('div', { class: 't-row' }, ...btns), note);
}

function wrapSection() {
  const out = h('div');
  const show = () => {
    const s = summary({ tasks: getTasks(), habits: getHabits(), habitDone: getHabitDone(), mood: getMood(), day: today() });
    out.replaceChildren(
      h('p', { text: `Tasks done: ${s.tasksDone} of ${s.tasksTotal}` }),
      h('p', { text: `Habits done: ${s.habitsDone} of ${s.habitsTotal}` }),
      h('p', { text: `Mood: ${s.mood ? MOODS[s.mood - 1] + ' ' + s.mood + '/5' : 'not set'}` }));
  };
  return Object.assign(card('Evening', h('button', { class: 't-primary', text: 'Wrap up my day', on: { click: show } }), out), { show, out });
}

// ---- mount ----
function watchMidnight(root, box, render) {
  const day = today();
  const onShow = () => {
    if (!box.isConnected) return document.removeEventListener('visibilitychange', onShow);
    if (document.visibilityState === 'visible' && dayChanged(day, today())) {
      document.removeEventListener('visibilitychange', onShow);
      root.replaceChildren();
      render(root);
    }
  };
  document.addEventListener('visibilitychange', onShow);
}

export default async function render(root) {
  const slots = {};
  const st = { w: load('weather', null), lists: null, reminders: [], lib: [] };
  syncWorkout();
  const focus = focusSection();
  const ctx = { still: false };
  const make = {
    head: () => headSection(st, ctx), banner: () => bannerSection(st), hero: () => heroSection(ctx, st, focus), tiles: () => tilesSection(ctx, st),
    week: weekSection, plan: () => planSection(ctx), tasks: () => tasksSection(ctx), habits: () => habitsSection(ctx),
  };
  const swap = (n) => { const next = make[n](); slots[n].replaceWith(next); slots[n] = next; };
  // Anything that changes tasks or habits also updates the hero, stat tiles and week strip.
  ctx.refresh = (...names) => {
    const all = new Set([...names, 'hero', 'tiles', 'week']);
    if (names.includes('habits')) all.add('head');
    for (const n of all) {
      if (n === 'wrap') { if (slots.wrap.out.childNodes.length) slots.wrap.show(); continue; }
      swap(n);
    }
  };
  const box = h('div', { class: 'today today-view' });
  root.append(box);
  for (const n of Object.keys(make)) slots[n] = make[n]();
  slots.wrap = wrapSection();
  box.append(slots.head, slots.banner, slots.hero, slots.tiles, slots.week, slots.tasks, slots.plan, slots.habits, focus, moodSection(), askSection(), slots.wrap, backupSection());
  ctx.still = true; // entrance animations play once, not on every redraw
  watchMidnight(root, box, render);
  const later = (p, fn) => p.then((v) => { if (box.isConnected) fn(v); });
  later(loadLists(), (l) => { st.lists = l; swap('head'); });
  later(fetchNow(), (w) => { st.w = w; swap('head'); });
  later(loadReminders(), (r) => { st.reminders = r; swap('banner'); swap('hero'); });
  later(loadMoneyLib(), (l) => { st.lib = l; swap('tiles'); });
}
