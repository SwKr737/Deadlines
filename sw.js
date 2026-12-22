// Keeps Deadlines opening when the phone has no signal: the page and the Firebase code are saved on the phone.
// Your deadlines themselves are kept by Firebase's offline storage, and changes sync once you're back online.

const CACHE = 'deadlines-v1';
const FILES = ['./', './index.html', './commands.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  // One missing file mustn't stop the rest from being saved.
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(FILES.map((file) => cache.add(file).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Firebase's code: each version's files never change, so keep them.
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const saved = await cache.match(request);
        if (saved) return saved;
        const fresh = await fetch(request);
        if (fresh.ok) cache.put(request, fresh.clone());
        return fresh;
      })
    );
    return;
  }

  // This page: the newest version when online, the saved one when not. It asks GitHub every time whether the page
  // changed (a quick check), so an update you upload shows up the next time you open Deadlines.
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      try {
        let fresh = await fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' });
        if (fresh.redirected) fresh = await fetch(request);
        if (fresh.ok) {
          const copy = fresh.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return fresh;
      } catch {
        return (await caches.match(request, { ignoreSearch: true })) || caches.match('./index.html');
      }
    })());
  }
});
