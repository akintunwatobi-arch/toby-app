import { dayKey } from '../dates.js';
import { h, empty } from '../ui.js';
import { loadEvents, saveEvents, addEvent, removeEvent, eventsOn, monthGrid, upcoming, toIcs, icsFileName, cleanEvent, formatTime } from './calendar-logic.js';

const today = () => dayKey(new Date());
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const prettyDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }); };

function toggle(label, on) {
  const b = h('button', { type: 'button', class: 'cal-tg' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(on), 'aria-label': label });
  b.addEventListener('click', () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); b.classList.toggle('on', v); });
  return { el: h('div', { class: 'cal-rem' }, b, h('span', { text: label })), get: () => b.getAttribute('aria-checked') === 'true' };
}

export default function render(root) {
  let events = loadEvents();
  const t = today();
  let year = Number(t.slice(0, 4));
  let month = Number(t.slice(5, 7));
  let selected = t;

  const gridCard = h('section', { class: 'cal-card cal-gridcard' });
  const sideCol = h('div', { class: 'cal-side' });
  root.append(h('div', { class: 'cal' }, h('h1', { text: 'Calendar' }), gridCard, sideCol));

  const persist = (next) => { events = next; saveEvents(events); draw(); };
  const shift = (n) => { month += n; if (month < 1) { month = 12; year--; } if (month > 12) { month = 1; year++; } draw(); };

  function gridSection() {
    const has = new Set(events.map((e) => e.date));
    const head = h('div', { class: 'cal-head' },
      h('button', { class: 'cal-nav', type: 'button', 'aria-label': 'Previous month', text: '‹', on: { click: () => shift(-1) } }),
      h('h2', { text: `${MONTHS[month - 1]} ${year}` }),
      h('button', { class: 'cal-nav', type: 'button', 'aria-label': 'Next month', text: '›', on: { click: () => shift(1) } }));
    const days = h('div', { class: 'cal-mh' }, ...['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => h('span', { text: d })));
    const grid = h('div', { class: 'cal-mg' });
    for (const c of monthGrid(year, month)) {
      if (!c) { grid.append(h('span', { class: 'cal-e0' })); continue; }
      const cls = ['cal-day', c === t ? 'today' : '', c === selected ? 'sel' : ''].filter(Boolean).join(' ');
      const b = h('button', { class: cls, type: 'button', 'aria-label': prettyDay(c) + (has.has(c) ? ', has events' : ''), 'aria-pressed': String(c === selected), text: String(Number(c.slice(8))), on: { click: () => { selected = c; draw(); } } });
      if (has.has(c)) b.append(h('i', { class: 'cal-dot' }));
      grid.append(b);
    }
    return [head, days, grid];
  }

  function dayPanel() {
    const list = eventsOn(events, selected);
    const rows = list.length ? list.map((e) => h('div', { class: 'cal-ev' },
      h('b', { text: formatTime(e.time) }), h('span', { class: 'cal-evt', text: e.title }),
      (e.remindDayBefore || e.remindAtTime) && h('span', { class: 'cal-bell', role: 'img', 'aria-label': 'Reminders on', text: '🔔' }),
      h('button', { class: 'cal-del', type: 'button', 'aria-label': `Delete ${e.title}`, text: '✕', on: { click: () => persist(removeEvent(events, e.id)) } })))
      : [empty('Nothing planned this day.')];

    const title = h('input', { type: 'text', placeholder: 'Event title', 'aria-label': 'Event title', maxlength: '100', enterkeyhint: 'done' });
    const time = h('input', { type: 'time', 'aria-label': 'Event time', value: '09:00' });
    const dayBefore = toggle('Remind me 1 day before', true);
    const atTime = toggle('Remind me at the time', true);
    const msg = h('p', { class: 'cal-note', role: 'status' });
    const draft = () => cleanEvent({ date: selected, time: time.value, title: title.value, remindDayBefore: dayBefore.get(), remindAtTime: atTime.get() });
    const save = h('button', { class: 'cal-btn cal-save', type: 'button', text: 'Save event' });
    const ics = h('button', { class: 'cal-btn', type: 'button', text: 'Add to iPhone Calendar', disabled: '' });
    const sync = () => { const ok = !!draft(); ics.disabled = !ok; msg.textContent = ok ? '' : 'Type a title and pick a time first.'; };
    sync();
    title.addEventListener('input', sync);
    time.addEventListener('input', sync);
    const doSave = () => {
      const e = draft();
      if (!e) { msg.textContent = 'Type a title and pick a time first.'; return; }
      persist(addEvent(events, e));
    };
    save.addEventListener('click', doSave);
    title.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') doSave(); });
    ics.addEventListener('click', () => {
      const e = draft();
      const text = e && toIcs(e);
      if (!text) return;
      const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
      const a = h('a', { href: url, download: icsFileName(e.title) });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      msg.textContent = 'Downloaded. Open the file to add it.';
    });
    return h('section', { class: 'cal-card' },
      h('h2', { class: 'cal-evh', text: prettyDay(selected) }), ...rows,
      h('div', { class: 'cal-form' }, h('div', { class: 'cal-trow' }, title, time), dayBefore.el, atTime.el,
        h('div', { class: 'cal-btnrow' }, save, ics),
        h('p', { class: 'cal-note', text: 'Add to iPhone Calendar gives real alerts even when the app is closed.' }), msg));
  }

  function comingUp() {
    const next = upcoming(events, new Date(), 5);
    return h('section', { class: 'cal-card' }, h('h2', { class: 'cal-evh', text: 'Coming up' }),
      ...(next.length ? next.map((e) => h('div', { class: 'cal-ev' },
        h('b', { text: e.date === t ? 'Today' : prettyDay(e.date).replace(/^\w+, /, '') }), h('span', { class: 'cal-evt', text: `${formatTime(e.time)}  ${e.title}` })))
        : [empty('No upcoming events.')]));
  }

  function draw() {
    gridCard.replaceChildren(...gridSection());
    sideCol.replaceChildren(dayPanel(), comingUp());
  }
  draw();
}
