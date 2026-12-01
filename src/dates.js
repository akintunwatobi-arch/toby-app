const TZ = 'America/Indiana/Indianapolis';

const parts = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

function localParts(d) {
  const p = {};
  for (const { type, value } of parts.formatToParts(d)) p[type] = value;
  return { year: p.year, month: p.month, day: p.day, hour: Number(p.hour) };
}

export function dayKey(d) {
  const { year, month, day } = localParts(d);
  return `${year}-${month}-${day}`;
}

export function greeting(d) {
  const { hour } = localParts(d);
  if (hour < 12) return 'Good morning, Toby';
  if (hour < 17) return 'Good afternoon, Toby';
  return 'Good evening, Toby';
}

function shiftDay(key, delta) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

export function streak(doneDays, today) {
  const done = new Set(doneDays);
  let cursor = done.has(today) ? today : shiftDay(today, -1);
  let count = 0;
  while (done.has(cursor)) {
    count++;
    cursor = shiftDay(cursor, -1);
  }
  return count;
}
