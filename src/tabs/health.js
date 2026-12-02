import { load, save } from '../store.js';
import { dayKey } from '../dates.js';
import { h, card, empty, addRow } from '../ui.js';
import { mealCards } from './health-meals.js';
import { DAY_NAMES, dayIndex, cleanPlan, planFor, cleanLog, logEntries, workoutStreak } from './health-logic.js';

const today = () => dayKey(new Date());

const getPlan = () => cleanPlan(load('workoutPlan', null));
const getLog = () => cleanLog(load('workoutLog', {}));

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

export default function render(root) {
  root.append(h('div', { class: 'today' }, h('h1', { text: 'Health' }), workoutCard(), mealCards()));
}
