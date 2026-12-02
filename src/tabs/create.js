import { load, save } from '../store.js';
import { dayKey } from '../dates.js';
import { h, card, empty, addRow } from '../ui.js';
import { asArray, isObj } from '../guards.js';
import { STEPS, nextStep, progress, sortVideos, toggleStep, newVideo } from './create-logic.js';

const PLATFORMS = [['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['both', 'Both']];
const PLATFORM_NAME = Object.fromEntries(PLATFORMS);
const PC_FOLDERS = [String.raw`Desktop\Automation`, String.raw`Desktop\Clipping`];

const getVideos = () => asArray(load('videos', []), (v) => isObj(v) && isObj(v.steps) && typeof v.id === 'string' && typeof v.title === 'string' && typeof v.created === 'string');
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

function videoCard(v, redraw) {
  const { done, total } = progress(v);
  const next = nextStep(v);
  const chips = STEPS.map((s) => h('button', { class: 't-chip' + (v.steps[s.key] ? ' on' : ''), 'aria-pressed': String(!!v.steps[s.key]),
    text: (v.steps[s.key] ? '✓ ' : '') + s.label,
    on: { click: () => { save('videos', getVideos().map((x) => (x.id === v.id ? toggleStep(x, s.key) : x))); redraw(); } } }));
  const del = h('button', { class: 't-del', text: '✕', 'aria-label': 'Delete video' });
  let timer = null;
  del.addEventListener('click', () => {
    if (timer) { save('videos', getVideos().filter((x) => x.id !== v.id)); redraw(); return; }
    del.textContent = 'Delete?';
    del.setAttribute('aria-label', 'Tap again to delete');
    timer = setTimeout(() => { timer = null; del.textContent = '✕'; del.setAttribute('aria-label', 'Delete video'); }, 3000);
  });
  return card(null,
    h('div', { class: 't-item' }, h('h2', { class: 't-vtitle', text: v.title }), del),
    h('p', { class: 't-dim t-tight', text: `${PLATFORM_NAME[v.platform] || 'Both'} · ${done}/${total} done` }),
    h('div', { class: 't-chips' }, ...chips),
    h('p', { class: 't-next', text: next ? `Next: ${next.label}` : 'All done! 🎉' }));
}

function listSection() {
  const box = h('div');
  const draw = () => {
    const vids = sortVideos(getVideos());
    box.replaceChildren(...(vids.length ? vids.map((v) => videoCard(v, draw)) : [card(null, empty('No videos yet. Add your first idea above.'))]));
  };
  draw();
  return { box, draw };
}

function addSection(onAdd) {
  let platform = 'both';
  const chips = PLATFORMS.map(([key, label]) => h('button', { class: 't-chip' + (key === platform ? ' on' : ''), text: label, 'aria-pressed': String(key === platform),
    on: { click: () => { platform = key; chips.forEach((c, i) => { const on = PLATFORMS[i][0] === key; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); }); } } }));
  return card('New video', h('div', { class: 't-chips' }, ...chips),
    addRow('Video title (e.g. 5 facts about owls)', 'Add', (title) => onAdd(title, platform)));
}

function linksSection() {
  const link = (href, text) => h('a', { class: 't-link', href, target: '_blank', rel: 'noopener', text });
  return card('Open', h('div', { class: 't-row' }, link('https://studio.youtube.com', 'YouTube Studio'), link('https://www.tiktok.com/upload', 'TikTok upload')));
}

function pcNote() {
  const note = card('Your PC apps', h('p', { text: "Your PC apps (Automation folder, Live Clipper at localhost:8765) can't be opened from the phone." }));
  if (window.matchMedia('(min-width: 900px)').matches) {
    for (const path of PC_FOLDERS) {
      const copy = h('button', { text: 'Copy', 'aria-label': `Copy ${path}` });
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(path); copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1500); } catch { /* ignore */ }
      });
      note.append(h('div', { class: 't-row' }, h('code', { class: 't-path', text: path }), copy));
    }
  }
  return note;
}

export default function render(root) {
  const list = listSection();
  const add = addSection((title, platform) => {
    save('videos', [...getVideos(), newVideo(title, platform, dayKey(new Date()), newId())]);
    list.draw();
  });
  root.append(h('div', { class: 'today' }, h('h1', { text: 'Create' }), add, list.box, linksSection(), pcNote()));
}
