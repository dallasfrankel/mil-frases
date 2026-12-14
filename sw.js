// Mil Frases offline cache, version 01a7b9630c
const CACHE = "mil-frases-01a7b9630c";
const CORE = ["./", "./index.html", "./sentences.json", "./course.json", "./topics.json", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("mil-frases-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const timeout = (ms) => new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) {
    // The app and its sentences: ask the server (revalidating, so a new version arrives on the next open), fall back to the cache when offline or slow.
    e.respondWith(Promise.race([fetch(e.request.url, { cache: "no-cache", credentials: "same-origin" }), timeout(4000)])
      .then((r) => { if (r && r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match("./index.html"))));
  } else if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    // Fonts: cache on first use; offline falls back to the system font if they were never cached.
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })));
  }
});
