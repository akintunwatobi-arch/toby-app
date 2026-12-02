import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { load, save } from '../src/store.js';
import { exportAll, importAll } from '../src/backup.js';
import { loadEvents, saveEvents, addEvent, removeEvent, eventsOn, monthGrid, upcoming, dueReminders, toIcs, cleanEvent, icsFileName } from '../src/tabs/calendar-logic.js';

function makeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
const fresh = () => Object.defineProperty(globalThis, 'localStorage', { value: makeStorage(), configurable: true, writable: true });
let original;
beforeEach(() => { original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'); fresh(); });
afterEach(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });

// Dec 2 2026, 2:00 PM Indianapolis (EST, UTC-5)
const NOW = new Date('2026-12-02T19:00:00Z');
const ev = (o = {}) => ({ id: 'a', date: '2026-12-02', time: '15:30', title: 'Dentist', remindDayBefore: true, remindAtTime: true, ...o });

test('monthGrid: Dec 2026 starts Tuesday, 31 days', () => {
  const g = monthGrid(2026, 12);
  assert.equal(g.length % 7, 0);
  assert.deepEqual(g.slice(0, 3), [null, null, '2026-12-01']);
  assert.equal(g.filter(Boolean).length, 31);
  assert.equal(g.filter(Boolean).at(-1), '2026-12-31');
});
test('monthGrid: leap and non-leap February, Sunday start', () => {
  assert.equal(monthGrid(2028, 2).filter(Boolean).length, 29);
  assert.equal(monthGrid(2027, 2).filter(Boolean).length, 28);
  assert.equal(monthGrid(2026, 2)[0], '2026-02-01'); // Feb 1 2026 is a Sunday
  assert.equal(monthGrid(2026, 2).length, 28);
});

test('cleanEvent validates and trims', () => {
  assert.equal(cleanEvent(ev({ title: '   ' })), null);
  assert.equal(cleanEvent(ev({ title: 5 })), null);
  assert.equal(cleanEvent(ev({ date: '2026-02-30' })), null);
  assert.equal(cleanEvent(ev({ date: '12/2/2026' })), null);
  assert.equal(cleanEvent(ev({ time: '25:00' })), null);
  assert.equal(cleanEvent(ev({ time: '9:00' })), null);
  assert.equal(cleanEvent(null), null);
  assert.equal(cleanEvent([]), null);
  assert.equal(cleanEvent(ev({ title: '  Hi  ' })).title, 'Hi');
  assert.equal(cleanEvent(ev({ title: 'x'.repeat(300) })).title.length, 100);
  assert.ok(cleanEvent({ ...ev(), id: undefined }).id);
});

test('add, remove, eventsOn', () => {
  let l = addEvent([], ev({ id: 'b', time: '18:00' }));
  l = addEvent(l, ev({ id: 'a', time: '08:00' }));
  assert.deepEqual(eventsOn(l, '2026-12-02').map((e) => e.id), ['a', 'b']);
  assert.equal(addEvent(l, ev({ title: '' })), l);
  assert.deepEqual(eventsOn(removeEvent(l, 'a'), '2026-12-02').map((e) => e.id), ['b']);
  assert.deepEqual(eventsOn(l, '2026-12-03'), []);
});

test('save/load round trip and garbage storage', () => {
  saveEvents([ev()]);
  assert.equal(loadEvents().length, 1);
  for (const bad of ['nope', 5, null, {}, [null, 3, 'x', { title: 'a' }, ev({ time: 'zz' })]]) {
    save('events', bad);
    assert.deepEqual(loadEvents(), []);
  }
  localStorage.setItem('toby:events', '{not json');
  assert.deepEqual(loadEvents(), []);
  save('events', [null, ev()]);
  assert.equal(loadEvents().length, 1);
});

test('upcoming: sorted, skips past, limits', () => {
  const l = [ev({ id: 'p', time: '13:00' }), ev({ id: 'x', date: '2026-12-09' }), ev({ id: 'y', date: '2026-12-03', time: '07:00' }), ev({ id: 'z' })];
  assert.deepEqual(upcoming(l, NOW, 5).map((e) => e.id), ['z', 'y', 'x']);
  assert.deepEqual(upcoming(l, NOW, 1).map((e) => e.id), ['z']);
});

test('dueReminders: today vs tomorrow, past, toggles', () => {
  const l = [
    ev({ id: 'late', time: '20:00' }),
    ev({ id: 'past', time: '09:00' }),
    ev({ id: 'tom', date: '2026-12-03', time: '07:05' }),
    ev({ id: 'tomOff', date: '2026-12-03', remindDayBefore: false }),
    ev({ id: 'todayOff', time: '16:00', remindAtTime: false }),
    ev({ id: 'later', date: '2026-12-04' }),
    ev({ id: 'yest', date: '2026-12-01' }),
  ];
  const r = dueReminders(l, NOW);
  assert.deepEqual(r, [
    { id: 'late', title: 'Dentist', when: 'today', time: '8:00 PM' },
    { id: 'tom', title: 'Dentist', when: 'tomorrow', time: '7:05 AM' },
  ]);
});
test('dueReminders: sorted by date then time', () => {
  const r = dueReminders([ev({ id: 'b', time: '20:00' }), ev({ id: 'a', time: '14:00' }), ev({ id: 'c', date: '2026-12-03', time: '01:00' })], NOW);
  assert.deepEqual(r.map((x) => x.id), ['a', 'b', 'c']);
});
test('dueReminders: midnight, year rollover, exact time, junk', () => {
  const justAfterMidnight = new Date('2026-12-02T05:00:00Z'); // 00:00 Dec 2 local
  assert.deepEqual(dueReminders([ev({ time: '00:00' })], justAfterMidnight).map((x) => [x.when, x.time]), [['today', '12:00 AM']]);
  const nye = new Date('2026-12-31T17:00:00Z');
  assert.deepEqual(dueReminders([ev({ date: '2027-01-01', time: '12:00' })], nye).map((x) => [x.when, x.time]), [['tomorrow', '12:00 PM']]);
  assert.deepEqual(dueReminders([ev({ time: '14:00' })], NOW).map((x) => x.when), ['today']);
  assert.deepEqual(dueReminders([ev({ time: '13:59' })], NOW), []);
  assert.deepEqual(dueReminders('junk', NOW), []);
});

test('toIcs format', () => {
  const s = toIcs(ev({ title: 'Meet; Bob, Co\\x\nline' }), NOW);
  assert.ok(s.startsWith('BEGIN:VCALENDAR\r\n') && s.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(s), 'only CRLF line breaks');
  assert.ok(s.includes('DTSTART:20261202T153000\r\n'));
  assert.ok(s.includes('DTEND:20261202T163000\r\n'));
  assert.ok(!/DTSTART[^\r]*Z/.test(s));
  assert.ok(s.includes('SUMMARY:Meet\\; Bob\\, Co\\\\x\\nline\r\n'));
  assert.equal((s.match(/BEGIN:VALARM/g) || []).length, 2);
  assert.ok(s.includes('TRIGGER:-P1D') && s.includes('TRIGGER:PT0S'));
  assert.ok(s.includes('ACTION:DISPLAY'));
  assert.match(s, /UID:a-[^\r]+@toby-app/);
});
test('toIcs: only enabled alarms, midnight rollover, invalid input, folding', () => {
  const one = toIcs(ev({ remindAtTime: false }), NOW);
  assert.equal((one.match(/BEGIN:VALARM/g) || []).length, 1);
  assert.ok(one.includes('TRIGGER:-P1D') && !one.includes('PT0S'));
  assert.equal(toIcs(ev({ remindAtTime: false, remindDayBefore: false }), NOW).includes('VALARM'), false);
  assert.ok(toIcs(ev({ date: '2026-12-31', time: '23:30' }), NOW).includes('DTEND:20270101T003000'));
  assert.equal(toIcs(ev({ title: '' }), NOW), null);
  assert.equal(toIcs(ev({ date: 'bad' }), NOW), null);
  for (const line of toIcs(ev({ title: 'y'.repeat(100) }), NOW).split('\r\n')) assert.ok(line.length <= 75);
});
test('icsFileName', () => {
  assert.equal(icsFileName('Dentist: 2pm!'), 'dentist-2pm.ics');
  assert.equal(icsFileName('???'), 'event.ics');
});

test('backup round trip keeps events; restore drops bad ones; wrong type rejected', () => {
  saveEvents([ev()]);
  const json = exportAll();
  assert.equal(JSON.parse(json).data.events.length, 1);
  fresh();
  assert.equal(importAll(json).ok, true);
  assert.deepEqual(load('events', null).map((e) => e.title), ['Dentist']);
  importAll(JSON.stringify({ version: 1, data: { events: [ev({ id: 'k' }), { junk: 1 }, null, ev({ time: 'x' })] } }));
  assert.deepEqual(load('events', null).map((e) => e.id), ['k']);
  importAll(JSON.stringify({ version: 1, data: { events: 'nope' } }));
  assert.equal(load('events', null).length, 1);
});
