import { load, save } from '../store.js';
import { h, card, empty } from '../ui.js';
import { timeAgo, httpsLink, topicItems } from './news-logic.js';

const TOPICS = [['business', 'Business'], ['sneaker', 'Sneaker'], ['tech', 'Tech'], ['world', 'World']];

async function getFeed() {
  try {
    const r = await fetch('data/feed.json', { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const feed = await r.json();
    if (!feed || typeof feed !== 'object') throw new Error('bad feed');
    save('feedCache', feed);
    return { feed, offline: r.headers.get('x-toby-offline') === '1' };
  } catch {
    const cached = load('feedCache', null);
    return cached && typeof cached === 'object' ? { feed: cached, offline: true } : { feed: null, offline: true };
  }
}

function headline(it) {
  const href = httpsLink(it.link);
  const meta = [it.source, timeAgo(it.published)].filter(Boolean).join(' · ');
  const body = [h('span', { class: 't-htitle', text: it.title }), h('span', { class: 't-dim t-tight', text: meta })];
  return href
    ? h('a', { class: 't-headline', href, target: '_blank', rel: 'noopener' }, ...body)
    : h('div', { class: 't-headline' }, ...body);
}

export default function render(root) {
  const saved = load('newsTopic', 'business');
  let topic = TOPICS.some(([k]) => k === saved) ? saved : 'business';
  let state = null;
  const chips = h('div', { class: 't-chips' });
  const info = h('p', { class: 't-dim t-tight' });
  const list = h('div');

  const draw = () => {
    chips.replaceChildren(...TOPICS.map(([key, label]) => h('button', { class: 't-chip' + (key === topic ? ' on' : ''), text: label, 'aria-pressed': String(key === topic),
      on: { click: () => { topic = key; save('newsTopic', key); draw(); } } })));
    if (!state) { info.textContent = 'Loading…'; list.replaceChildren(); return; }
    const when = state.feed ? timeAgo(state.feed.updated) : '';
    info.replaceChildren(when ? `Updated ${when} ` : '');
    if (state.offline) info.append(h('span', { class: 't-tag', text: 'offline' }));
    const items = topicItems(state.feed, topic);
    list.replaceChildren(card(null, ...(items.length ? items.map(headline) : [empty(state.feed ? 'No headlines for this topic yet.' : 'No news yet. Connect to the internet once to load it.')])));
  };

  root.append(h('div', { class: 'today' }, h('h1', { text: 'News' }), chips, info, list));
  const cached = load('feedCache', null);
  if (cached && typeof cached === 'object') state = { feed: cached, offline: false };
  draw();
  getFeed().then((s) => { state = s; draw(); });
}
