// One installed build is served as a complete offline snapshot. Updates wait until the old
// game and board windows close; an active run never switches to a partly updated set of files.
import { BUILD } from './js/build.js';

const VERSION = BUILD;
const CACHE = 'ghostrise-' + VERSION;
const FILES = ['./', 'index.html', 'board.html', 'css/style.css', 'js/game.js', 'js/art.js', 'js/audio.js', 'js/store.js', 'js/board.js', 'js/rules.js', 'js/turns.js', 'js/qr.js', 'js/build.js', 'icon.svg', 'manifest.webmanifest'];
const TIMEOUT_MS = 10000;
const urls = FILES.map(path => new URL(path, self.registration.scope).href);
const assets = new Set(urls);

async function installSnapshot() {
  const existed = (await caches.keys()).includes(CACHE);
  if (existed) {
    const cache = await caches.open(CACHE);
    const present = await Promise.all(urls.map(url => cache.match(url)));
    // A release must change BUILD. Never overwrite a complete cache still used by that build.
    if (present.every(Boolean)) return;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    // Finish every download and check the label before writing the new cache. The previous
    // build's cache stays available if the network, a deployment or a download fails.
    const responses = await Promise.all(urls.map(async url => {
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('Cannot cache ' + url + ': ' + response.status);
      await response.clone().arrayBuffer();
      return response;
    }));
    const buildText = await responses[FILES.indexOf('js/build.js')].clone().text();
    const found = buildText.match(/export\s+const\s+BUILD\s*=\s*['"]([^'"]+)['"]/);
    if (!found || found[1] !== BUILD) throw new Error('Build changed during offline setup');
    const cache = await caches.open(CACHE);
    const writes = await Promise.allSettled(responses.map((response, i) => cache.put(urls[i], response)));
    if (writes.some(result => result.status === 'rejected')) {
      // Let every write settle first, otherwise a late put could recreate a partial cache.
      if (!existed) await caches.delete(CACHE);
      throw new Error('Offline storage is full or unavailable');
    }
  } finally { clearTimeout(timer); }
}

self.addEventListener('install', event => {
  event.waitUntil(installSnapshot());
  // No skipWaiting: staff close both windows between sessions before taking a new build.
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // An update reaches this point after the old worker's controlled windows have closed.
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('ghostrise-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;
  const key = url.origin + url.pathname;
  if (!assets.has(key)) return;
  // Query strings select booth/challenge behavior, not different copies of the game files.
  // Never search another build's cache or fetch one newer module into this installed build.
  event.respondWith(caches.open(CACHE).then(cache => cache.match(key)).then(hit => hit || Response.error()));
});

self.addEventListener('message', event => {
  if (!event.data || event.data.type !== 'ghostrise-cache-status' || !event.ports[0]) return;
  event.waitUntil((async () => {
    let ready = false;
    try {
      const cache = await caches.open(CACHE);
      const present = await Promise.all(urls.map(url => cache.match(url)));
      ready = present.every(Boolean);
    } catch (e) { /* the page shows offline setup as incomplete */ }
    event.ports[0].postMessage({ build: BUILD, ready });
  })());
});
