import { load, save } from '../store.js';
import { dayKey } from '../dates.js';
import { h, card, empty, addRow } from '../ui.js';
import { exportAll, importAll, restoreMessage, markBackup } from '../backup.js';
import { weekKey, isSunday, last7, journalEntries, cleanReview, recentReviews, cleanGoals, cleanFavorites } from './me-logic.js';

const today = () => dayKey(new Date());
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const MOODS = ['😞', '😕', '😐', '🙂', '😄'];

const getGoals = () => cleanGoals(load('goals', []));
const getFavs = () => cleanFavorites(load('favorites', null));
const field = (label, value = '', type = 'text') => {
  const el = type === 'area' ? h('textarea', { 'aria-label': label, placeholder: label, rows: '2' }) : h('input', { type: 'text', 'aria-label': label, placeholder: label });
  el.value = value;
  return el;
};

function confirmDelete(onDelete, label) {
  let timer = null;
  const b = h('button', { class: 't-del', text: '✕', 'aria-label': label });
  b.addEventListener('click', () => {
    if (timer) { clearTimeout(timer); onDelete(); return; }
    b.textContent = 'Delete?';
    timer = setTimeout(() => { timer = null; b.textContent = '✕'; }, 3000);
  });
  return b;
}

function goalsSection() {
  const box = h('div');
  const draw = () => {
    const goals = getGoals();
    const write = (next) => { save('goals', next); draw(); };
    box.replaceChildren(card('Goals',
      ...(goals.length ? goals.map((g) => h('div', { class: 't-item' + (g.done ? ' done' : '') },
        h('label', {}, h('input', { type: 'checkbox', ...(g.done ? { checked: '' } : {}), on: { change: () => write(getGoals().map((x) => (x.id === g.id ? { ...x, done: !x.done } : x))) } }), h('span', { text: g.text })),
        confirmDelete(() => write(getGoals().filter((x) => x.id !== g.id)), `Delete goal ${g.text}`))) : [empty('No goals yet.')]),
      addRow('New goal', 'Add', (text) => write([...getGoals(), { id: newId(), text, done: false }]))));
  };
  draw();
  return box;
}

function moodSection() {
  const mood = load('mood', {});
  const cols = last7(mood, today()).map((d) => h('div', { class: 't-mcol', role: 'img', 'aria-label': `${d.day}: ${d.score ? `mood ${d.score} of 5` : 'no entry'}` },
    h('div', { class: 't-mtrack' }, d.score ? h('div', { class: 't-mbar', style: `height:${d.score * 20}%` }) : null),
    h('span', { class: 't-dim', text: d.letter })));
  const notes = journalEntries(mood, today(), 14);
  return card('Mood, last 7 days', h('div', { class: 't-mood7' }, ...cols),
    h('h3', { text: 'Journal, last 14 days' }),
    ...(notes.length ? notes.map((n) => h('p', { class: 't-note' }, h('strong', { text: n.day + ' ' }), h('span', { text: n.note }))) : [empty('No notes yet. Add one on the Today tab.')]));
}

function reviewSection() {
  const box = h('div');
  const draw = () => {
    const wk = weekKey(today());
    const cur = cleanReview(load('reviews', {})?.[wk]);
    const wins = field('Wins this week', cur.wins, 'area');
    const lessons = field('Lessons learned', cur.lessons, 'area');
    const next = cur.next3.map((v, i) => field(`Next week top ${i + 1}`, v));
    const msg = h('p', { class: 't-dim t-tight', role: 'status' });
    const reviews = load('reviews', {});
    const saveBtn = h('button', { class: 't-primary', text: 'Save review', on: { click: () => {
      const all = load('reviews', {});
      save('reviews', { ...(all && typeof all === 'object' && !Array.isArray(all) ? all : {}), [wk]: { wins: wins.value.trim(), lessons: lessons.value.trim(), next3: next.map((n) => n.value.trim()) } });
      draw(); box.querySelector('[role=status]').textContent = 'Saved';
    } } });
    const past = recentReviews(reviews, 5).filter((r) => r.week !== wk).slice(0, 4);
    const sunday = isSunday(today());
    box.replaceChildren(h('section', { class: 't-card' + (sunday ? ' t-sunday' : '') },
      h('h2', { text: 'Weekly review' }),
      h('p', { class: 't-dim t-tight', text: sunday ? "It's Sunday: a good time to look back." : `Week of ${wk}` }),
      wins, lessons, h('h3', { text: "Next week's top 3" }), ...next, saveBtn, msg),
      ...(past.length ? [card('Past reviews', ...past.map((r) => h('div', { class: 't-past' },
        h('strong', { text: `Week of ${r.week}` }),
        h('p', { class: 't-tight', text: `Wins: ${r.wins || '-'}` }),
        h('p', { class: 't-tight', text: `Lessons: ${r.lessons || '-'}` }),
        h('p', { class: 't-tight', text: `Top 3: ${r.next3.filter(Boolean).join(', ') || '-'}` }))))] : []));
  };
  draw();
  return box;
}

function favoritesSection() {
  const box = h('div');
  const draw = () => {
    const f = getFavs();
    const write = (next) => { save('favorites', next); draw(); };
    const vRef = field('Verse reference (e.g. Psalm 23:1)');
    const vText = field('Verse text', '', 'area');
    const qText = field('Quote text', '', 'area');
    const qAuthor = field('Author');
    const addVerse = h('button', { text: 'Add verse', on: { click: () => {
      if (!vRef.value.trim() || !vText.value.trim()) return;
      write({ ...getFavs(), verses: [...getFavs().verses, { ref: vRef.value.trim(), text: vText.value.trim() }] });
    } } });
    const addQuote = h('button', { text: 'Add quote', on: { click: () => {
      if (!qText.value.trim()) return;
      write({ ...getFavs(), quotes: [...getFavs().quotes, { text: qText.value.trim(), author: qAuthor.value.trim() || 'Unknown' }] });
    } } });
    const row = (label, i, kind) => h('div', { class: 't-item' }, h('span', { class: 't-grow', text: label }),
      confirmDelete(() => write({ ...getFavs(), [kind]: getFavs()[kind].filter((_, j) => j !== i) }), 'Delete favorite'));
    box.replaceChildren(card('Favorites',
      h('p', { class: 't-dim t-tight', text: 'Yours show up in the daily verse and quote on Today.' }),
      ...f.verses.map((v, i) => row(`${v.ref}: ${v.text}`, i, 'verses')),
      ...f.quotes.map((q, i) => row(`"${q.text}" - ${q.author}`, i, 'quotes')),
      !f.verses.length && !f.quotes.length ? empty('None yet.') : null,
      h('h3', { text: 'Add a verse' }), vRef, vText, addVerse,
      h('h3', { text: 'Add a quote' }), qText, qAuthor, addQuote));
  };
  draw();
  return box;
}

function backupSection() {
  const msg = h('p', { class: 't-dim t-tight', role: 'status' });
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: '', 'aria-label': 'Choose backup file' });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    let r = { valid: false, ok: false, written: 0, failed: 0 };
    try { r = importAll(await f.text()); } catch { /* unreadable file stays invalid */ }
    file.value = '';
    msg.textContent = restoreMessage(r);
    if (r.ok) setTimeout(() => location.reload(), 600);
  });
  const download = h('button', { text: 'Download backup', on: { click: () => {
    markBackup();
    const url = URL.createObjectURL(new Blob([exportAll()], { type: 'application/json' }));
    const a = h('a', { href: url, download: `toby-backup-${today()}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    msg.textContent = 'Backup downloaded';
  } } });
  let armed = null;
  const restore = h('button', { text: 'Restore', on: { click: () => {
    if (armed) { clearTimeout(armed); armed = null; restore.textContent = 'Restore'; file.click(); return; }
    msg.textContent = 'Restore replaces matching data. Tap again to confirm.';
    restore.textContent = 'Tap to confirm';
    armed = setTimeout(() => { armed = null; restore.textContent = 'Restore'; msg.textContent = ''; }, 4000);
  } } });
  return Object.assign(card('Backup', h('p', { class: 't-dim t-tight', text: 'Your data lives on this phone. Download a copy now and then. Restore only replaces what is in the file; anything else stays.' }),
    h('p', { class: 't-dim t-tight', text: "iPhone can clear this app's data if you don't open it for about a week. Download a backup now and then." }), h('div', { class: 't-row' }, download, restore), file, msg), { id: 'backup' });
}

export default function render(root) {
  root.append(h('div', { class: 'today' }, h('h1', { text: 'Me' }), goalsSection(), moodSection(), reviewSection(), favoritesSection(), backupSection()));
}
