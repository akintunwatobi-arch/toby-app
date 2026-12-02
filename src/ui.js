export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  const { class: cls, text, on, ...rest } = props;
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  for (const [k, v] of Object.entries(rest)) el.setAttribute(k, v);
  for (const [ev, fn] of Object.entries(on || {})) el.addEventListener(ev, fn);
  el.append(...kids.filter(Boolean));
  return el;
}

export const empty = (msg) => h('p', { class: 't-empty', text: msg });
// Red gradient hero card (same look as Today's "Next up").
export const hero = (tag, title, sub) => h('section', { class: 'td-hero td-solo' }, h('span', { class: 'td-tag', text: tag }), h('h2', { text: title }), h('p', { text: sub }));
export const card = (title, ...kids) => h('section', { class: 't-card' }, title && h('h2', { text: title }), ...kids);

export function addRow(placeholder, label, onAdd) {
  const input = h('input', { type: 'text', placeholder, 'aria-label': placeholder, enterkeyhint: 'done' });
  const go = () => { const v = input.value.trim(); if (v) { input.value = ''; onAdd(v); } };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  return h('div', { class: 't-row' }, input, h('button', { text: label, on: { click: go } }));
}
