// Built by scripts/build-sw.js. Don't edit sw.js by hand.
const CACHE = 'guitar-26ca4aa27bba';
const FILES = [
  "./",
  "manifest.webmanifest",
  "vendor/svguitar.umd.js",
  "css/app.css",
  "data/chords.json",
  "data/songs.json",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/maskable-512.png",
  "js/app.js",
  "js/chords.js",
  "js/dom.js",
  "js/drill.js",
  "js/offline.js",
  "js/scores.js",
  "js/songs.js",
  "js/sound.js",
  "js/store.js",
  "js/strum.js",
  "js/today.js",
  "js/together.js",
  "js/wake.js"
];

self.addEventListener('install', (event) => {
  // 'reload' skips the browser's own cache, so every file comes from the same version.
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('guitar-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
    return hit ?? fetch(request);
  }));
});
