// Stale-while-revalidate for the app shell; network-first (cache fallback) for data/feed.json.
const CACHE = "toby-v13"; // bump on release
// Every code file is listed so a release swaps in all at once, never a mix of old and new.
const SHELL = ["./", "index.html", "app.css", "calendar.css", "data/meals.json", "data/prices.json", "manifest.webmanifest",
  "fonts/orbitron.woff2", "fonts/exo2.woff2", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
  "src/app.js", "src/backup.js", "src/daily.js", "src/dates.js", "src/guards.js", "src/store.js", "src/ui.js", "src/weather.js", "src/workout-sync.js",
  "src/tabs/calendar-logic.js", "src/tabs/calendar.js", "src/tabs/create-logic.js", "src/tabs/create.js", "src/tabs/health-logic.js",
  "src/tabs/health-meals.js", "src/tabs/health.js", "src/tabs/me-logic.js", "src/tabs/me.js", "src/tabs/meals-logic.js",
  "src/tabs/money-logic.js", "src/tabs/money.js", "src/tabs/news-logic.js", "src/tabs/news.js", "src/tabs/prices-logic.js",
  "src/tabs/today-logic.js", "src/tabs/today.js"];

self.addEventListener("install", (e) => {
  // cache:"reload" skips the browser's 10-minute HTTP cache, which was serving the old files after a release.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const put = (res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; };
  if (url.pathname.endsWith("/data/feed.json")) {
    // Network first. The cached fallback is marked so the page can show "offline".
    e.respondWith(fetch(req).then(put).catch(() => caches.match(req).then((hit) => hit
      ? new Response(hit.body, { status: 200, headers: { "content-type": hit.headers.get("content-type") || "application/json", "x-toby-offline": "1" } })
      : Response.error())));
    return;
  }
  // Cached copy now, refreshed in the background for next time.
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req, { cache: "no-cache" }).then(put).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return net.then((r) => r || Response.error());
  }));
});
