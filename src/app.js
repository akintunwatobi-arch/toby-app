const TABS = ["today", "create", "news", "money", "me"];
const renderers = {};
const view = document.getElementById("view");
const buttons = [...document.querySelectorAll("#tabs button")];

export function registerTab(id, render) { renderers[id] = render; }

function placeholder(id) {
  return (root) => { root.innerHTML = `<h1>${id[0].toUpperCase() + id.slice(1)}</h1>`; };
}

async function load(id) {
  if (renderers[id]) return;
  try { registerTab(id, (await import(`./tabs/${id}.js`)).default); }
  catch { registerTab(id, placeholder(id)); }
}

async function show(id) {
  await load(id);
  buttons.forEach((b) => b.classList.toggle("on", b.dataset.tab === id));
  view.innerHTML = "";
  view.scrollTop = 0;
  renderers[id](view);
  try { localStorage.setItem("toby.tab", id); } catch {}
}

buttons.forEach((b) => b.addEventListener("click", () => show(b.dataset.tab)));

let first = TABS[0];
try { const t = localStorage.getItem("toby.tab"); if (TABS.includes(t)) first = t; } catch {}
show(first);

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
