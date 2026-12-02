import { markFirstUse } from "./backup.js";

const TABS = ["today", "calendar", "create", "health", "news", "me"];
const renderers = {};
const view = document.getElementById("view");
const buttons = [...document.querySelectorAll("#tabs button")];

export function registerTab(id, render) { renderers[id] = render; }

function placeholder(id) {
  return (root) => { root.innerHTML = `<h1>${id[0].toUpperCase() + id.slice(1)}</h1>`; };
}

const failed = new Set();
// Returns the renderer. A failed import is NOT registered, so the next visit retries.
async function load(id) {
  if (renderers[id]) return renderers[id];
  // A failed import stays failed in the browser's module map, so retries use a fresh URL.
  const retry = failed.has(id) ? `?r=${Date.now()}` : "";
  try { registerTab(id, (await import(`./tabs/${id}.js${retry}`)).default); }
  catch (e) { console.error(e); failed.add(id); return placeholder(id); }
  return renderers[id];
}

markFirstUse();

let cur;
async function show(id) {
  cur = id;
  const render = await load(id);
  if (cur !== id) return;
  buttons.forEach((b) => b.classList.toggle("on", b.dataset.tab === id));
  view.innerHTML = "";
  view.scrollTop = 0;
  render(view);
  try { localStorage.setItem("toby.tab", id); } catch {}
}

// Jump to a tab from another tab, then scroll to an element id on it.
export async function goTo(id, anchor) {
  await show(id);
  if (anchor) document.getElementById(anchor)?.scrollIntoView();
}

buttons.forEach((b) => b.addEventListener("click", () => show(b.dataset.tab)));

let first = TABS[0];
try { const t = localStorage.getItem("toby.tab"); if (TABS.includes(t)) first = t; } catch {}
show(first);

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
