// Stale-while-revalidate for the app shell; network-first (cache fallback) for data/feed.json.
const CACHE = "toby-v12"; // bump on release
const SHELL = ["./", "index.html", "app.css", "calendar.css", "data/meals.json", "data/prices.json", "manifest.webmanifest", "src/app.js",
  "fonts/orbitron.woff2", "fonts/exo2.woff2", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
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
    const net = fetch(req).then(put).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return net.then((r) => r || Response.error());
  }));
});
