// Offline cache so the booth keeps running if the venue Wi-Fi drops.
// Network first: when the machine is online it always gets the newest files, and falls back to the
// cache only when the network does not answer within 2.5 seconds. The cache name carries the build
// label (see js/build.js), so every deploy replaces the old cache.
const VERSION = new URL(self.location.href).searchParams.get('v') || 'boot';
const CACHE = 'skyflick-' + VERSION;
const FILES = ['./', 'index.html', 'board.html', 'css/style.css', 'js/game.js', 'js/art.js', 'js/audio.js', 'js/store.js', 'js/board.js', 'js/rules.js', 'js/build.js', 'icon.svg', 'manifest.webmanifest'];
const TIMEOUT_MS = 2500;

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('skyflick-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// One cache entry per file, whatever the query string (?booth, ?beat=12345 and so on).
function fromNetwork(request, key) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
    fetch(request).then(res => {
      clearTimeout(timer);
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      resolve(res);
    }, err => { clearTimeout(timer); reject(err); });
  });
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return; // booth relay calls and live events are never cached
  const key = url.origin + url.pathname;
  e.respondWith(fromNetwork(e.request, key).catch(() => caches.match(key, { ignoreSearch: true }).then(hit => hit || Response.error())));
});
