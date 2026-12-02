import { load, save } from '../store.js';
import { dayKey } from '../dates.js';
import { h, card, empty, addRow } from '../ui.js';
import { DAY_NAMES, dayIndex, cleanPlan, planFor, cleanLog, logEntries, workoutStreak, cleanMeals, mealsOn, dayTotal, last7Totals, cleanCalGoal, pct, parseCal } from './health-logic.js';

const today = () => dayKey(new Date());
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

const getPlan = () => cleanPlan(load('workoutPlan', null));
const getLog = () => cleanLog(load('workoutLog', {}));
const getMeals = () => cleanMeals(load('meals', {}));
const getGoal = () => cleanCalGoal(load('calGoal', null));

function workoutCard() {
  const box = h('div');
  const draw = () => {
    const plan = getPlan();
    const log = getLog();
    const day = today();
    const done = day in log;
    const n = workoutStreak(log, day);
    const tap = h('button', { class: 't-habit' + (done ? ' on' : ''), 'aria-pressed': String(done),
      on: { click: () => {
        const cur = getLog();
        if (day in cur) delete cur[day]; else cur[day] = planFor(getPlan(), day);
        save('workoutLog', cur); draw();
      } } },
    h('span', { text: (done ? '✓ ' : '○ ') + `Today: ${planFor(plan, day) || 'Rest'}` }), h('span', { class: 't-streak', text: `🔥 ${n}` }));
    const inputs = plan.map((p, i) => {
      const el = h('input', { type: 'text', 'aria-label': `${DAY_NAMES[i]} workout`, placeholder: 'Rest' });
      el.value = p;
      el.addEventListener('change', () => { const next = getPlan(); next[i] = el.value.trim(); save('workoutPlan', next); draw(); });
      return h('label', { class: 't-day' + (i === dayIndex(day) ? ' now' : '') }, h('span', { text: DAY_NAMES[i] }), el);
    });
    const entries = logEntries(log, 7);
    box.replaceChildren(card('Workout plan',
      h('div', { class: 't-item' }, tap),
      h('h3', { text: 'Weekly schedule' }), ...inputs,
      h('h3', { text: 'Log, last 7' }),
      ...(entries.length ? entries.map((e) => h('p', { class: 't-note' }, h('strong', { text: e.day + ' ' }), h('span', { text: e.what || 'Workout' }))) : [empty('Tick today when you finish.')]),
      addRow('What did you do today?', 'Log', (text) => { save('workoutLog', { ...getLog(), [day]: text }); draw(); })));
  };
  draw();
  return box;
}

function mealsCard() {
  const box = h('div');
  const draw = () => {
    const day = today();
    const goal = getGoal();
    const list = mealsOn(getMeals(), day);
    const total = dayTotal(getMeals(), day);
    const msg = h('p', { class: 't-dim t-tight', role: 'status' });
    const goalIn = h('input', { type: 'text', inputmode: 'numeric', 'aria-label': 'Daily calorie goal', placeholder: 'Daily calorie goal' });
    goalIn.value = goal ? String(goal) : '';
    const setGoal = h('button', { text: 'Set', on: { click: () => {
      const g = cleanCalGoal(parseCal(goalIn.value));
      if (g === null) { msg.textContent = 'Enter a calorie goal like 2000'; return; }
      save('calGoal', g); draw();
    } } });
    const name = h('input', { type: 'text', 'aria-label': 'Meal name', placeholder: 'Meal name' });
    const cal = h('input', { type: 'text', inputmode: 'numeric', 'aria-label': 'Calories', placeholder: 'Calories' });
    const add = h('button', { text: 'Add', on: { click: () => {
      const c = parseCal(cal.value);
      if (!name.value.trim() || c === null) { msg.textContent = 'Enter a meal name and calories (whole number)'; return; }
      const all = getMeals();
      save('meals', { ...all, [day]: [...(all[day] || []), { id: newId(), name: name.value.trim().slice(0, 60), cal: c }] });
      draw();
    } } });
    const del = (m) => h('button', { class: 't-del', text: '✕', 'aria-label': `Delete ${m.name}`, on: { click: () => {
      const all = getMeals();
      save('meals', { ...all, [day]: (all[day] || []).filter((x) => x.id !== m.id) }); draw();
    } } });
    const cols = last7Totals(getMeals(), day);
    const max = Math.max(goal || 0, ...cols.map((c) => c.total), 1);
    box.replaceChildren(card('Meals and calories',
      h('div', { class: 't-row' }, goalIn, setGoal),
      h('p', { class: 't-big', text: goal ? `${total} / ${goal} cal` : `${total} cal` }),
      goal ? h('div', { class: 't-bar', role: 'img', 'aria-label': `${pct(total, goal)} percent of goal` }, h('div', { class: 't-barfill', style: `width:${pct(total, goal)}%` })) : empty('Set a goal to see your progress bar.'),
      ...(list.length ? list.map((m) => h('div', { class: 't-item' }, h('span', { class: 't-grow', text: `${m.name}: ${m.cal} cal` }), del(m))) : [empty('No meals logged today.')]),
      h('div', { class: 't-row' }, name, cal, add), msg,
      h('h3', { text: 'Last 7 days' }),
      h('div', { class: 't-mood7' }, ...cols.map((c) => h('div', { class: 't-mcol', role: 'img', 'aria-label': `${c.day}: ${c.total} calories` },
        h('div', { class: 't-mtrack' }, c.total ? h('div', { class: 't-mbar', style: `height:${Math.max(4, Math.round((c.total / max) * 100))}%` }) : null),
        h('span', { class: 't-dim', text: c.letter })))),
      h('p', { class: 't-dim t-tight', text: 'Tracking only, not medical advice.' })));
  };
  draw();
  return box;
}

export default function render(root) {
  root.append(h('div', { class: 'today' }, h('h1', { text: 'Health' }), workoutCard(), mealsCard()));
}
