// Works offline: always try the network first so updates show up, fall back to the saved copy.
const C = 'scrap16', FILES = ['./', 'style.css', 'timeline.css', 'guide.html', 'keys.html', 'vendor/peerjs.min.js', 'fonts/archivo.woff2', 'icon.svg', 'icon-180.png', 'manifest.webmanifest', ...['app', 'art', 'bend', 'demo', 'dsp', 'engine', 'files', 'keys', 'lessons', 'link', 'params', 'sing', 'store', 'timeline', 'who', 'worklet'].map(f => `js/${f}.js`)];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
