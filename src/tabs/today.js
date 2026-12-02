import { load, save } from '../store.js';
import { dayKey, greeting } from '../dates.js';
import { todayVerse, todayQuote, loadLists } from '../daily.js';
import { fetchNow } from '../weather.js';
import { h, card, empty, addRow } from '../ui.js';
import { asArray, asObject, isObj } from '../guards.js';
import { backupDue, backupData } from '../backup.js';
import { syncWorkout, habitToggled } from '../workout-sync.js';
import { goTo } from '../app.js';
import { dayChanged, focusLeft, dropTaskFromTop3, dropHabitFromDone, pickTop3, sortTasks, openToday, defaultHabits, habitStreak, summary } from './today-logic.js';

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
function headerSection(wx) {
  const now = new Date();
  const date = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Indiana/Indianapolis' });
  return h('header', {}, h('h1', { text: greeting(now) }), h('p', { class: 't-dim', text: date }), wx);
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

function dailySection(lists) {
  const day = today();
  const v = todayVerse(day, lists.verses);
  const q = todayQuote(day, lists.quotes);
  if (!v && !q) return h('section', { class: 't-card t-compact' }, h('h2', { text: 'Daily' }), empty('Your verse and quote show up here.'));
  return h('section', { class: 't-card t-compact' }, h('h2', { text: 'Daily' }),
    v && h('blockquote', { text: `"${v.text}"` }, h('cite', { text: ` ${v.ref}` })),
    v && q && h('hr', { class: 't-div' }),
    q && h('blockquote', { text: `"${q.text}"` }, h('cite', { text: ` ${q.author}` })));
}

// One line under the date, like "37°F · Clear sky".
function weatherSection(w) {
  if (!w) return h('p', { class: 't-wx', text: 'No weather yet. It loads when you are online.' });
  return h('p', { class: 't-wx', text: `${w.tempF}°F · ${w.summary}${w.rainSoon ? ' · rain soon' : ''}${w.stale ? ' · offline' : ''}` });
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
  return card('Tasks',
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
  return card('Focus (25 min)', view, h('div', { class: 't-row' },
    h('button', { text: 'Start', on: { click: start } }), h('button', { text: 'Pause', on: { click: pause } }),
    h('button', { text: 'Reset', on: { click: reset } })));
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
  syncWorkout();
  const make = { plan: planSection, tasks: tasksSection, habits: habitsSection };
  const ctx = {
    refresh(...names) {
      for (const n of names) {
        if (n === 'wrap') { if (slots.wrap.out.childNodes.length) slots.wrap.show(); continue; }
        const next = make[n](ctx);
        slots[n].replaceWith(next);
        slots[n] = next;
      }
    },
  };
  const box = h('div', { class: 'today' });
  root.append(box);
  slots.weather = weatherSection(load('weather', null));
  slots.plan = planSection(ctx);
  slots.tasks = tasksSection(ctx);
  slots.habits = habitsSection(ctx);
  slots.wrap = wrapSection();
  const daily = h('div');
  box.append(headerSection(slots.weather), daily, slots.plan, slots.tasks, slots.habits, askSection(), focusSection(), moodSection(), slots.wrap, backupSection());
  watchMidnight(root, box, render);
  const lists = await loadLists();
  daily.replaceWith(dailySection(lists));
  const w = await fetchNow();
  const nw = weatherSection(w);
  slots.weather.replaceWith(nw);
}
