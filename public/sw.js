// Vite replaces these values with the complete production shell.
const precache = [];
const cacheName = "sike-shell-dev";

self.addEventListener("install", (event) => {
  if (!precache.length) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  event.waitUntil(caches.open(cacheName).then((cache) =>
    cache.addAll(precache.map((url) => new Request(url, { cache: "reload" })))
  ));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("sike-shell-") && name !== cacheName) await caches.delete(name);
    }
    if (!precache.length) await self.registration.unregister();
    else await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (!precache.length || request.method !== "GET" || url.origin !== self.location.origin ||
      url.pathname.startsWith("/api/") || url.pathname === "/healthz") return;

  let key = url.pathname;
  if (!precache.includes(key)) {
    if (request.mode !== "navigate" || /\.[^/]+$/.test(key)) return;
    key = "/index.html";
  }
  event.respondWith(caches.open(cacheName).then(async (cache) =>
    (await cache.match(key)) ?? fetch(request)
  ));
});
