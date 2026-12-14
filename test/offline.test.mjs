// Exercise the worker's lifecycle and routing with real Request/Response objects and a
// small CacheStorage stand-in, including network and quota failures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { BUILD } from '../js/build.js';

const source = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const files = JSON.parse(source.match(/const FILES = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
const scope = 'https://example.test/ghostrise/';
const urls = files.map(file => new URL(file, scope).href);
const cacheName = 'ghostrise-' + BUILD;

function worker({ failedFetch = '', failedPut = '', servedBuild = BUILD } = {}) {
  const handlers = new Map(), storage = new Map();
  let fetches = 0, puts = 0, settledPuts = 0, claims = 0, skips = 0;
  const cacheFor = name => {
    if (!storage.has(name)) storage.set(name, new Map());
    const items = storage.get(name);
    return {
      async match(request) { return items.get(typeof request === 'string' ? request : request.url)?.clone(); },
      async put(request, response) {
        puts++;
        const url = typeof request === 'string' ? request : request.url;
        if (failedPut) await new Promise(resolve => setTimeout(resolve, url.endsWith(failedPut) ? 1 : 5));
        settledPuts++;
        if (failedPut && url.endsWith(failedPut)) throw new Error('quota exceeded');
        items.set(url, response.clone());
      }
    };
  };
  const context = {
    BUILD, URL, Request, Response, AbortController, setTimeout, clearTimeout,
    self: {
      registration: { scope }, location: { href: scope + 'sw.js?v=' + BUILD, origin: 'https://example.test' },
      addEventListener(type, fn) { handlers.set(type, fn); },
      skipWaiting() { skips++; },
      clients: { async claim() { claims++; } }
    },
    caches: {
      async keys() { return [...storage.keys()]; },
      async open(name) { return cacheFor(name); },
      async delete(name) { return storage.delete(name); }
    },
    async fetch(url) {
      fetches++;
      if (failedFetch && url.endsWith(failedFetch)) return new Response('temporarily unavailable', { status: 503 });
      return new Response(url.endsWith('js/build.js')
        ? "export const BUILD = '" + servedBuild + "';"
        : 'snapshot: ' + url, { status: 200 });
    }
  };
  vm.runInNewContext(source.replace(/^import \{ BUILD \} from '\.\/js\/build\.js';\n/m, ''), context);
  return {
    storage, handlers,
    counts: () => ({ fetches, puts, settledPuts, claims, skips }),
    async lifecycle(type) {
      let work;
      handlers.get(type)({ waitUntil(promise) { work = promise; } });
      await work;
    },
    fetch(url, method = 'GET') {
      let answer;
      handlers.get('fetch')({ request: new Request(url, { method }), respondWith(promise) { answer = promise; } });
      return answer;
    },
    async status() {
      let work, reply;
      handlers.get('message')({
        data: { type: 'ghostrise-cache-status' }, ports: [{ postMessage(value) { reply = value; } }],
        waitUntil(promise) { work = promise; }
      });
      await work;
      return reply;
    }
  };
}

test('install completes every file in one version and leaves an active game running', async () => {
  const w = worker();
  w.storage.set('ghostrise-previous', new Map([['old', new Response('old')]]));
  await w.lifecycle('install');
  assert.equal(w.storage.get(cacheName).size, files.length);
  assert.ok(w.storage.has('ghostrise-previous'));
  assert.equal(w.counts().skips, 0);
  assert.equal(w.counts().claims, 0);
  const status = await w.status();
  assert.equal(status.build, BUILD);
  assert.equal(status.ready, true);
});

test('an HTTP failure during installation leaves the previous complete build intact', async () => {
  const w = worker({ failedFetch: 'js/art.js' });
  w.storage.set('ghostrise-previous', new Map([['old', new Response('old')]]));
  await assert.rejects(w.lifecycle('install'), /Cannot cache/);
  assert.equal(w.storage.has(cacheName), false);
  assert.equal(w.storage.get('ghostrise-previous').size, 1);
  assert.equal(w.counts().puts, 0);
});

test('a deploy that changes the build label during download is not installed', async () => {
  const w = worker({ servedBuild: '2099.01.01-99' });
  await assert.rejects(w.lifecycle('install'), /Build changed/);
  assert.equal(w.storage.has(cacheName), false);
  assert.equal(w.counts().puts, 0);
});

test('a quota failure waits for all cache writes, then removes the failed new cache', async () => {
  const w = worker({ failedPut: 'js/audio.js' });
  w.storage.set('ghostrise-previous', new Map([['old', new Response('old')]]));
  await assert.rejects(w.lifecycle('install'), /storage is full/);
  assert.equal(w.counts().settledPuts, files.length);
  assert.equal(w.storage.has(cacheName), false);
  assert.equal(w.storage.get('ghostrise-previous').size, 1);
});

test('a complete cache already used by the same build is never overwritten', async () => {
  const w = worker({ failedFetch: 'js/game.js', failedPut: 'js/art.js' });
  const old = new Map(urls.map(url => [url, new Response('existing: ' + url)]));
  w.storage.set(cacheName, old);
  await w.lifecycle('install');
  assert.equal(w.counts().fetches, 0);
  assert.equal(w.counts().puts, 0);
  assert.equal(await w.storage.get(cacheName).get(urls[0]).clone().text(), 'existing: ' + urls[0]);
});

test('cached booth and challenge requests use only the installed build without any network fetch', async () => {
  const w = worker();
  await w.lifecycle('install');
  const calls = w.counts().fetches;
  const title = await w.fetch(scope + '?booth');
  const challenge = await w.fetch(scope + '?beat=12345');
  const script = await w.fetch(scope + 'js/game.js?v=next');
  assert.equal(await title.text(), 'snapshot: ' + scope);
  assert.equal(await challenge.text(), 'snapshot: ' + scope);
  assert.equal(await script.text(), 'snapshot: ' + scope + 'js/game.js');
  assert.equal(w.counts().fetches, calls);
  assert.equal(w.fetch(scope + 'api/scores?day=2026-12-14'), undefined);
  assert.equal(w.fetch(scope + 'js/game.js', 'POST'), undefined);
  assert.equal(w.fetch('https://other.test/ghostrise/js/game.js'), undefined);
  assert.equal(w.fetch(scope + 'media/hero.png'), undefined);
});

test('a missing asset fails closed and reports incomplete offline setup, even if another build has it', async () => {
  const w = worker();
  await w.lifecycle('install');
  const url = scope + 'css/style.css';
  w.storage.get(cacheName).delete(url);
  w.storage.set('ghostrise-other', new Map([[url, new Response('wrong version')]]));
  const response = await w.fetch(url);
  assert.equal(response.type, 'error');
  assert.equal((await w.status()).ready, false);
});

test('activation removes obsolete game caches and keeps unrelated site caches', async () => {
  const w = worker();
  await w.lifecycle('install');
  w.storage.set('ghostrise-previous', new Map());
  w.storage.set('another-app', new Map());
  await w.lifecycle('activate');
  assert.ok(w.storage.has(cacheName));
  assert.equal(w.storage.has('ghostrise-previous'), false);
  assert.ok(w.storage.has('another-app'));
  assert.equal(w.counts().claims, 1);
});
