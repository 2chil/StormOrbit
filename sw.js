/* StormOrbit offline cache — same-origin assets only. No network requests to any third party. */
const CACHE = "stormorbit-v4";
const ASSETS = [
  "./",
  "./index.html",
  "./about.html",
  "./faq.html",
  "./privacy.html",
  "./404.html",
  "./swppp-template.html",
  "./swppp-inspection-checklist.html",
  "./stormwater-inspection-report-template.html",
  "./free-swppp-builder.html",
  "./assets/style.css",
  "./assets/library.js",
  "./assets/pro.js",
  "./assets/ga-init.js",
  "./assets/consent.js",
  "./assets/app.js",
  "./assets/vendor/pdf-lib.min.js",
  "./assets/favicon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/og-image.png",
  "./manifest.webmanifest"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.all(ASSETS.map((a) => cache.add(a).catch(() => null)))).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => null);
        }
        return res;
      }).catch(() => caches.match("./index.html"));
    })
  );
});
