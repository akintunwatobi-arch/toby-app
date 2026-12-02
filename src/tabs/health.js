import { load, save } from '../store.js';
import { dayKey } from '../dates.js';
import { h, card, empty, addRow, hero } from '../ui.js';
import { mealCards } from './health-meals.js';
import { setWorkoutDone, syncWorkout } from '../workout-sync.js';
import { DAY_NAMES, dayIndex, cleanPlan, planFor, cleanLog, logEntries, workoutStreak, isDefaultPlan } from './health-logic.js';

const today = () => dayKey(new Date());

const getPlan = () => cleanPlan(load('workoutPlan', null));
const getLog = () => cleanLog(load('workoutLog', {}));

function workoutCard() {
  const box = h('div');
  let editOpen = null; // null = follow the default: open while the schedule is untouched
  const draw = () => {
    const plan = getPlan();
    const log = getLog();
    const day = today();
    const done = day in log;
    const n = workoutStreak(log, day);
    const tap = h('button', { class: 't-habit' + (done ? ' on' : ''), 'aria-pressed': String(done),
      on: { click: () => {
        setWorkoutDone(day, !(day in getLog()), planFor(getPlan(), day)); draw();
      } } },
    h('span', { text: (done ? '✓ ' : '○ ') + `Today: ${planFor(plan, day) || 'Rest'}` }), h('span', { class: 't-streak', text: `🔥 ${n}` }));
    const inputs = plan.map((p, i) => {
      const el = h('input', { type: 'text', 'aria-label': `${DAY_NAMES[i]} workout`, placeholder: 'Rest' });
      el.value = p;
      el.addEventListener('change', () => { const next = getPlan(); next[i] = el.value.trim(); save('workoutPlan', next); draw(); });
      return h('label', { class: 't-day' + (i === dayIndex(day) ? ' now' : '') }, h('span', { text: DAY_NAMES[i] }), el);
    });
    const schedule = h('details', { class: 't-details' }, h('summary', { text: 'Edit schedule' }), ...inputs);
    schedule.open = editOpen ?? isDefaultPlan(plan);
    schedule.addEventListener('toggle', () => { editOpen = schedule.open; });
    const entries = logEntries(log, 7);
    box.replaceChildren(card('Workout plan',
      h('div', { class: 't-item' }, tap),
      schedule,
      h('h3', { text: 'Log, last 7' }),
      ...(entries.length ? entries.map((e) => h('p', { class: 't-note' }, h('strong', { text: e.day + ' ' }), h('span', { text: e.what || 'Workout' }))) : [empty('Tick today when you finish.')]),
      addRow('What did you do today?', 'Log', (text) => { save('workoutLog', { ...getLog(), [day]: text }); setWorkoutDone(day, true, text); draw(); })));
  };
  draw();
  return box;
}

export default function render(root) {
  syncWorkout();
  const day = today();
  const n = workoutStreak(getLog(), day);
  root.append(h('div', { class: 'today' }, h('h1', { text: 'Health' }),
    hero('Today', planFor(getPlan(), day) || 'Rest', n > 0 ? `${n} day workout streak` : 'No workout streak yet'), mealCards(workoutCard())));
}
