// Offline shell: network first, fall back to the last good copy.
const CACHE = 'wp-shell-v104';
const MEDIA = 'wp-media'; // filled by the app's "prepare for service" step; kept across versions
const SHELL = ['/', '/app.js', '/lib.mjs', '/qr.mjs', '/pptx.mjs', '/songimport.mjs', '/config.js', '/styles.css', '/output.html', '/output.js', '/manifest.webmanifest', '/fonts.css', '/ui-fonts.css', '/ui/inter-latin.woff2', '/ui/inter-tight-latin.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== MEDIA).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request; const url = new URL(req.url);
  // Media and fonts stored in Supabase Storage (another origin): same offline behaviour as the app's own /media/ files.
  const st = req.method === 'GET' && url.origin !== location.origin && /\/storage\/v1\/object\/public\/(media|fonts)\/([^/?]+)$/.exec(url.pathname);
  if (st) { e.respondWith(st[1] === 'media' ? mediaResponse(req, '/media/' + st[2]) : fontResponse(req)); return; }
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api') || url.pathname === '/ws' || url.pathname.startsWith('/remote/')) return;
  if (url.pathname.startsWith('/media/')) { e.respondWith(mediaResponse(req)); return; }
  const key = url.pathname.startsWith('/output/') ? '/output.html' : req.mode === 'navigate' ? '/' : url.pathname === '/fonts.css' ? '/fonts.css' : req.url;
  e.respondWith(fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); } return res; })
    .catch(() => caches.match(key).then((r) => r || caches.match('/'))));
});

// Media: serve from the pre-downloaded copy when we have one (including Range requests for video), else the network.
async function mediaResponse(req, key) {
  const cache = await caches.open(MEDIA);
  const hit = await cache.match(key || new URL(req.url).pathname);
  if (!hit) return fetch(req);
  const range = req.headers.get('range');
  if (!range) return hit;
  const m = /bytes=(\d*)-(\d*)/.exec(range); const blob = await hit.blob(); const size = blob.size;
  let start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]); let end = m[1] !== '' && m[2] !== '' ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (!(start <= end) || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(blob.slice(start, end + 1), { status: 206, headers: { 'Content-Type': hit.headers.get('Content-Type') || 'application/octet-stream', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' } });
}

// Font files never change under the same name: keep the first copy.
async function fontResponse(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req.url, res.clone());
  return res;
}
