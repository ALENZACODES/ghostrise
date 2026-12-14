// Checks on the project files themselves, the kind of slip that only shows at the booth.
// Run from the repo root with:  node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { BUILD } from '../js/build.js';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');

test('the build label has the form year.month.day-number', () => {
  assert.match(BUILD, /^20\d\d\.\d\d\.\d\d-\d+$/);
});

test('every script and page the game needs is in the offline cache list', () => {
  const sw = read('sw.js');
  const files = JSON.parse(sw.match(/const FILES = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  for (const f of files) if (f !== './') assert.ok(existsSync(new URL(f, root)), 'cached file is missing: ' + f);
  for (const js of readdirSync(new URL('js/', root)).filter(n => n.endsWith('.js'))) assert.ok(files.includes('js/' + js), 'js/' + js + ' is not cached for offline use');
  for (const f of ['index.html', 'board.html', 'css/style.css', 'icon.svg', 'manifest.webmanifest']) assert.ok(files.includes(f), f + ' is not cached');
});

test('the README, the booth guide and the trial sheet describe the build in this checkout', () => {
  for (const doc of ['README.md', 'BOOTH.md', 'docs/PLAYER_TRIAL.md']) assert.ok(read(doc).includes('build **' + BUILD + '**') || read(doc).includes('build ' + BUILD), doc + ' does not name build ' + BUILD);
});

test('the offline cache is named after the build and never caches relay calls', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("import { BUILD } from './js/build.js'"));
  assert.ok(sw.includes("'ghostrise-' + BUILD") || sw.includes("'ghostrise-' + VERSION"));
  assert.ok(sw.includes("includes('/api/')"));
  for (const page of ['js/game.js', 'js/board.js']) {
    assert.ok(read(page).includes("register('sw.js?v=' + encodeURIComponent(BUILD), { type: 'module'"));
  }
});

test('every module a script imports exists', () => {
  for (const js of readdirSync(new URL('js/', root)).filter(n => n.endsWith('.js'))) {
    for (const m of read('js/' + js).matchAll(/from '\.\/([\w.-]+)'/g)) assert.ok(existsSync(new URL('js/' + m[1], root)), js + ' imports missing ' + m[1]);
  }
});

test('the pages load the files they say they load', () => {
  for (const page of ['index.html', 'board.html']) {
    for (const m of read(page).matchAll(/(?:src|href)="([^"#:]+)"/g)) assert.ok(existsSync(new URL(m[1], root)), page + ' refers to missing ' + m[1]);
  }
});

test('the leaderboard screen has every element its script fills in', () => {
  const html = read('board.html'), js = read('js/board.js');
  for (const m of js.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes('id="' + m[1] + '"'), 'board.html has no #' + m[1]);
});

test('the booth guide names every staff button the way the leaderboard page labels it', () => {
  const nav = read('board.html').match(/<nav id="staff-tools"[^>]*>([\s\S]*?)<\/nav>/)[1];
  const labels = [...nav.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map(m => m[1].trim());
  assert.equal(labels.length, 5);
  const guide = read('BOOTH.md');
  for (const label of labels) assert.ok(guide.includes('**' + label + '**'), 'BOOTH.md does not name the ' + label + ' button');
});

test('the relay serves exactly the folders and files the game is made of', () => {
  const java = read('server/src/dev/ghostrise/relay/Relay.java');
  const list = name => [...java.match(new RegExp(name + ' = Set\\.of\\(([^)]*)\\)'))[1].matchAll(/"([^"]+)"/g)].map(m => m[1]).sort();
  assert.deepEqual(list('ROOT_FILES'), ['board.html', 'icon.svg', 'index.html', 'manifest.webmanifest', 'sw.js']);
  assert.deepEqual(list('WEB_DIRS'), ['css', 'js', 'media']);
});
