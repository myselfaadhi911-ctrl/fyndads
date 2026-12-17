/* FYNDADZ Workspace service worker — network first, so updates reach phones right away; cache is the offline fallback. */
const CACHE = 'fyndadz-workspace-v7';
const CORE = ['./', './index.html', './style.css', './helpers.js', './app.js', './manifest.webmanifest', './brand/fyndadz-wordmark.png', './brand/icon-192.png', './brand/favicon-64.png', './brand/fyndadz-symbol.png', './fonts/nebula-regular.woff2'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || caches.match('./index.html'))));
});
