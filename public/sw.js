// Offline shell: network first, fall back to the last good copy.
const CACHE = 'wp-shell-v2';
const SHELL = ['/', '/app.js', '/lib.mjs', '/styles.css', '/output.html', '/output.js', '/manifest.webmanifest', '/fonts.css'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api') || url.pathname === '/ws') return;
  const key = url.pathname.startsWith('/output/') ? '/output.html' : req.mode === 'navigate' ? '/' : url.pathname === '/fonts.css' ? '/fonts.css' : req.url;
  e.respondWith(fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); } return res; })
    .catch(() => caches.match(key).then((r) => r || caches.match('/'))));
});
