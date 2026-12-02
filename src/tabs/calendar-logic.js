import { load, save } from '../store.js';
import { dayKey } from '../dates.js';
import { asArray } from '../guards.js';

const TZ = 'America/Indiana/Indianapolis';
const clock = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const pad = (n) => String(n).padStart(2, '0');

export function validDate(s) {
  const m = typeof s === 'string' && DATE_RE.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}
export const validTime = (s) => typeof s === 'string' && TIME_RE.test(s);

// Returns a clean event, or null if it can't be one.
export function cleanEvent(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const title = typeof e.title === 'string' ? e.title.trim().slice(0, 100).trim() : '';
  if (!title || !validDate(e.date) || !validTime(e.time)) return null;
  const id = typeof e.id === 'string' && e.id ? e.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return { id, date: e.date, time: e.time, title, remindDayBefore: e.remindDayBefore !== false && !!e.remindDayBefore, remindAtTime: e.remindAtTime !== false && !!e.remindAtTime };
}

const byWhen = (a, b) => (a.date + a.time < b.date + b.time ? -1 : a.date + a.time > b.date + b.time ? 1 : 0);
const clean = (list) => asArray(list).map(cleanEvent).filter(Boolean).sort(byWhen);

export const loadEvents = () => clean(load('events', []));
export const saveEvents = (list) => save('events', clean(list));

// Invalid event: returns the list unchanged.
export function addEvent(list, e) {
  const c = cleanEvent(e);
  return c ? [...clean(list), c].sort(byWhen) : list;
}
export const removeEvent = (list, id) => asArray(list).filter((e) => e && e.id !== id);
export const eventsOn = (list, dateStr) => asArray(list).filter((e) => e && e.date === dateStr).sort(byWhen);

// month is 1-12. Sunday first. Leading/trailing nulls pad to whole weeks.
export function monthGrid(year, month) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = Array(first).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${year}-${pad(month)}-${pad(d)}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

function nowParts(now) {
  const p = {};
  for (const { type, value } of clock.formatToParts(now)) p[type] = value;
  return { date: dayKey(now), time: `${p.hour}:${p.minute}` };
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function formatTime(t) {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

export function upcoming(list, now = new Date(), n = 5) {
  const { date, time } = nowParts(now);
  const key = date + time;
  return clean(list).filter((e) => e.date + e.time >= key).slice(0, n);
}

export function dueReminders(events, now = new Date()) {
  const { date, time } = nowParts(now);
  const tomorrow = addDays(date, 1);
  const out = [];
  for (const e of clean(events)) {
    if (e.date === date && e.remindAtTime && e.time >= time) out.push({ id: e.id, title: e.title, when: 'today', time: formatTime(e.time) });
    else if (e.date === tomorrow && e.remindDayBefore) out.push({ id: e.id, title: e.title, when: 'tomorrow', time: formatTime(e.time) });
  }
  return out;
}

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// Lines over 75 characters are folded (continuation lines start with a space).
function fold(line) {
  const parts = [];
  while (line.length > 75) { parts.push(line.slice(0, 75)); line = ' ' + line.slice(75); }
  parts.push(line);
  return parts.join('\r\n');
}
const stamp = (date, time) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;

// Returns an .ics string, or null for an invalid event. `now` only feeds DTSTAMP/UID.
export function toIcs(event, now = new Date()) {
  const e = cleanEvent(event);
  if (!e) return null;
  const [y, mo, d] = e.date.split('-').map(Number);
  const [hh, mm] = e.time.split(':').map(Number);
  const end = new Date(Date.UTC(y, mo - 1, d, hh + 1, mm));
  const endDate = end.toISOString().slice(0, 10);
  const endTime = `${pad(end.getUTCHours())}:${pad(end.getUTCMinutes())}`;
  const dtstamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const alarm = (trigger) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:${trigger}`, 'END:VALARM'];
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Toby App//Calendar//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${e.id}-${dtstamp}@toby-app`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART:${stamp(e.date, e.time)}`,
    `DTEND:${stamp(endDate, endTime)}`,
    `SUMMARY:${esc(e.title)}`,
    ...(e.remindDayBefore ? alarm('-P1D') : []),
    ...(e.remindAtTime ? alarm('PT0S') : []),
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

export const icsFileName = (title) => (String(title).trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40) || 'event') + '.ics';
