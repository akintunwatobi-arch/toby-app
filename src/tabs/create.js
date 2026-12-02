import { load, save } from '../store.js';
import { dayKey } from '../dates.js';
import { h, card, empty, addRow, hero } from '../ui.js';
import { asArray, isObj } from '../guards.js';
import { STEPS, CHECKS, VIEW_PLATFORMS, nextStep, progress, sortVideos, toggleStep, newVideo, toggleCheck, checkProgress,
  parseViews, addViews, viewsByPlatform, totalViews, bestVideo, addIdea, removeIdea, latestIdeas, videoFromIdea } from './create-logic.js';

const PLATFORMS = [['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['both', 'Both']];
const PLATFORM_NAME = Object.fromEntries(PLATFORMS);
const IDEAS_SHOWN = 5;

const today = () => dayKey(new Date());
const fmt = (n) => n.toLocaleString('en-US');
const getVideos = () => asArray(load('videos', []), (v) => isObj(v) && isObj(v.steps) && typeof v.id === 'string' && typeof v.title === 'string' && typeof v.created === 'string');
const getIdeas = () => asArray(load('ideas', []), (i) => isObj(i) && typeof i.id === 'string' && typeof i.text === 'string' && typeof i.date === 'string');
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const openIds = new Set(); // videos whose checklist/views panel is open, kept across redraws

function chipRow(options, current, onPick) {
  let cur = current;
  const chips = options.map(([key, label]) => h('button', { class: 't-chip' + (key === cur ? ' on' : ''), text: label, 'aria-pressed': String(key === cur),
    on: { click: () => { cur = key; onPick(key); chips.forEach((c, i) => { const on = options[i][0] === key; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); }); } } }));
  return h('div', { class: 't-chips' }, ...chips);
}

function detailsBox(v, write) {
  const checks = CHECKS.map((c) => {
    const on = v.check?.[c.key] === true;
    return h('button', { class: 't-chip' + (on ? ' on' : ''), 'aria-pressed': String(on), text: (on ? '✓ ' : '') + c.label,
      on: { click: () => write((x) => toggleCheck(x, c.key)) } });
  });
  const by = viewsByPlatform(v);
  let platform = VIEW_PLATFORMS[0];
  const num = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'Views', 'aria-label': 'Views', enterkeyhint: 'done' });
  const date = h('input', { type: 'date', value: today(), 'aria-label': 'Date of this count' });
  const msg = h('p', { class: 't-dim t-tight', role: 'status' });
  const add = () => {
    const n = parseViews(num.value);
    if (n === null) { msg.textContent = 'Type the number of views'; return; }
    write((x) => addViews(x, platform, n, date.value || today()));
  };
  num.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  return h('div', { class: 't-more' },
    h('h3', { text: 'Posting checklist' }), h('div', { class: 't-chips' }, ...checks),
    h('h3', { text: 'Views' }),
    h('p', { class: 't-dim t-tight', text: `YouTube ${fmt(by.youtube)} · TikTok ${fmt(by.tiktok)}` }),
    chipRow(PLATFORMS.filter(([k]) => VIEW_PLATFORMS.includes(k)), platform, (k) => { platform = k; }),
    h('div', { class: 't-row' }, num, date), h('button', { class: 't-primary', text: 'Save views', on: { click: add } }), msg);
}

function videoCard(v, redraw) {
  const { done, total } = progress(v);
  const ready = checkProgress(v);
  const views = totalViews(v);
  const next = nextStep(v);
  const write = (fn) => { save('videos', getVideos().map((x) => (x.id === v.id ? fn(x) : x))); redraw(); };
  const chips = STEPS.map((s) => h('button', { class: 't-chip' + (v.steps[s.key] ? ' on' : ''), 'aria-pressed': String(!!v.steps[s.key]),
    text: (v.steps[s.key] ? '✓ ' : '') + s.label, on: { click: () => write((x) => toggleStep(x, s.key)) } }));
  const del = h('button', { class: 't-del', text: '✕', 'aria-label': 'Delete video' });
  let timer = null;
  del.addEventListener('click', () => {
    if (timer) { save('videos', getVideos().filter((x) => x.id !== v.id)); redraw(); return; }
    del.textContent = 'Delete?';
    del.setAttribute('aria-label', 'Tap again to delete');
    timer = setTimeout(() => { timer = null; del.textContent = '✕'; del.setAttribute('aria-label', 'Delete video'); }, 3000);
  });
  const more = h('details', { class: 't-details' }, h('summary', { text: 'Checklist and views' }), detailsBox(v, write));
  more.open = openIds.has(v.id);
  more.addEventListener('toggle', () => { more.open ? openIds.add(v.id) : openIds.delete(v.id); });
  const info = [PLATFORM_NAME[v.platform] || 'Both', `${done}/${total} done`, `${ready.done}/${ready.total} ready`, views ? `${fmt(views)} views` : null].filter(Boolean).join(' · ');
  return card(null,
    h('div', { class: 't-item' }, h('h2', { class: 't-vtitle', text: v.title }), del),
    h('p', { class: 't-dim t-tight', text: info }),
    h('div', { class: 't-chips' }, ...chips),
    h('p', { class: 't-next', text: next ? `Next: ${next.label}` : 'All done! 🎉' }),
    more);
}

function listSection() {
  const box = h('div');
  const draw = () => {
    const all = getVideos();
    const vids = sortVideos(all);
    const best = bestVideo(all);
    box.replaceChildren(
      ...(best ? [h('p', { class: 't-dim t-tight t-best', text: `Best so far: ${best.title} (${fmt(totalViews(best))} views)` })] : []),
      ...(vids.length ? vids.map((v) => videoCard(v, draw)) : [card(null, empty('No videos yet. Add your first idea above.'))]));
  };
  draw();
  return { box, draw };
}

function ideasSection(onMake) {
  const box = h('div');
  const draw = () => {
    const all = getIdeas();
    const rows = latestIdeas(all, IDEAS_SHOWN).map((idea) => h('div', { class: 't-item' },
      h('span', { class: 't-grow', text: idea.text }),
      h('button', { class: 't-make', text: 'Make video', 'aria-label': `Make video from ${idea.text}`, on: { click: () => {
        save('videos', [...getVideos(), videoFromIdea(idea, today(), newId())]);
        save('ideas', removeIdea(getIdeas(), idea.id));
        draw(); onMake();
      } } }),
      h('button', { class: 't-del', text: '✕', 'aria-label': `Delete idea ${idea.text}`, on: { click: () => { save('ideas', removeIdea(getIdeas(), idea.id)); draw(); } } })));
    box.replaceChildren(card('Quick idea',
      addRow('Got an idea? Type it here', 'Add', (text) => { save('ideas', addIdea(getIdeas(), text, today(), newId())); draw(); }),
      ...rows,
      all.length > IDEAS_SHOWN ? h('p', { class: 't-dim t-tight', text: `+${all.length - IDEAS_SHOWN} older ideas` }) : null));
  };
  draw();
  return box;
}

function addSection(onAdd) {
  let platform = 'both';
  return card('New video', chipRow(PLATFORMS, platform, (k) => { platform = k; }),
    addRow('Video title (e.g. 5 facts about owls)', 'Add', (title) => onAdd(title, platform)));
}

function linksSection() {
  const link = (href, text) => h('a', { class: 't-link', href, target: '_blank', rel: 'noopener', text });
  return card('Open', h('div', { class: 't-row' }, link('https://studio.youtube.com', 'YouTube Studio'), link('https://www.tiktok.com/upload', 'TikTok upload')));
}

export default function render(root) {
  const list = listSection();
  const ideas = ideasSection(() => list.draw());
  const add = addSection((title, platform) => {
    save('videos', [...getVideos(), newVideo(title, platform, today(), newId())]);
    list.draw();
  });
  const lead = sortVideos(getVideos())[0];
  const step = lead && nextStep(lead);
  root.append(h('div', { class: 'today' }, h('h1', { text: 'Create' }),
    step ? hero('In progress', lead.title, `Next: ${step.label}`) : hero('Create', 'Pick your next video', 'Add an idea below and turn it into a video.'), ideas, add, list.box, linksSection()));
}
