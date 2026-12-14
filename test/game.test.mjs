import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as rules from '../js/rules.js';

// Execute the actual game loop and event handlers. Only browser drawing, sound and storage are
// replaced here; these checks do not test rendering or replace the real-browser booth checks.
const source = readFileSync(new URL('../js/game.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '');

function game() {
  let now = 0, frame = null, seed = 19;
  const windowEvents = new Map(), documentEvents = new Map(), canvasEvents = new Map();
  const scores = [], messages = [], sounds = [];
  const on = (events, type, fn) => {
    if (!events.has(type)) events.set(type, []);
    events.get(type).push(fn);
  };
  const emit = (events, type, fields = {}) => {
    for (const fn of events.get(type) || []) fn({ type, preventDefault() {}, ...fields });
  };
  const gradient = { addColorStop() {} };
  const context = new Proxy({
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    measureText: text => ({ width: String(text).length * 9 })
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const canvas = { style: {}, getContext: () => context, addEventListener: (type, fn) => on(canvasEvents, type, fn) };
  const document = {
    hidden: false, fullscreenEnabled: false, fullscreenElement: null,
    documentElement: {}, getElementById: () => canvas,
    addEventListener: (type, fn) => on(documentEvents, type, fn),
    querySelector: () => null
  };
  const today = () => '2026-12-14';
  const top = (day = today(), count = 10) => scores.filter(s => s.day === day)
    .sort((a, b) => b.score - a.score || a.ts - b.ts).slice(0, count);
  const store = {
    ns: '', persistent: true,
    all: () => scores,
    top,
    rankOf: entry => top(entry.day, Infinity).findIndex(s => s.id === entry.id) + 1,
    rankFor: score => top(today(), Infinity).filter(s => s.score >= score).length + 1,
    countDay: day => top(day, Infinity).length,
    add(entry) {
      const saved = { ...entry, id: 'test' + scores.length, day: today(), ts: now };
      scores.push(saved);
      return saved;
    }
  };
  const sfx = new Proxy({ muted: true }, {
    get: (target, key) => key in target ? target[key] : () => { sounds.push(key); }
  });
  const art = new Proxy({
    C: new Proxy({}, { get: () => '#ffffff' }),
    fit: (_ctx, _text, size) => size
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const math = Object.create(Math);
  math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const sandbox = {
    A: art, Sfx: sfx, R: rules, Store: store,
    Relay: { expected: false, detect: async () => false },
    BUILD: 'flow-test', today, live: message => messages.push(message),
    document, navigator: { webdriver: true },
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, isSecureContext: false,
    location: { search: '?booth', origin: 'http://booth.test', pathname: '/' },
    performance: { now: () => now },
    URLSearchParams, Math: math,
    matchMedia: () => ({ matches: false }),
    addEventListener: (type, fn) => on(windowEvents, type, fn),
    requestAnimationFrame: fn => { frame = fn; return 1; },
    console: { error: error => { throw error; } }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(source, sandbox, { filename: 'js/game.js' });
  const k = sandbox.__skyflick;
  function tick(ms) {
    now += ms;
    assert.equal(typeof frame, 'function', 'the game keeps its animation loop alive');
    const next = frame;
    frame = null;
    next(now);
  }
  function pointer(x, y) {
    emit(canvasEvents, 'pointerdown', { clientX: x, clientY: y, pointerType: 'mouse', timeStamp: now });
  }
  function press(label) {
    const button = k.buttons.find(b => b.label === label);
    assert.ok(button, label + ' is available');
    pointer(button.x + button.w / 2, button.y + button.h / 2);
  }
  function hit(kind = 'puff') {
    const target = k.g?.targets.find(o => o.kind === kind && o.x >= 0 && o.x <= 1280);
    assert.ok(target, kind + ' is on the play field');
    pointer(target.x, target.y);
  }
  function start() {
    k.start();
    tick(2401);
    assert.equal(k.state, 'play');
    tick(200);
  }
  function finishByIdle() {
    start();
    hit();
    tick(10001);
    assert.equal(k.state, 'entry');
    tick(700);
  }
  function key(key) { emit(windowEvents, 'keydown', { key }); }
  function save(name = 'SKY') {
    for (const letter of name) key(letter);
    press('SAVE SCORE');
    assert.equal(k.state, 'results');
  }
  return {
    k, scores, sounds, messages, tick, pointer, press, hit, start, finishByIdle, key, save,
    now: () => now,
    jumpWithoutFrame: ms => { now += ms; },
    hide() {
      document.hidden = true;
      emit(documentEvents, 'visibilitychange');
      document.hidden = false;
    }
  };
}

test('the real run ends at 45 elapsed seconds even after a comet slow effect', () => {
  const g = game();
  g.start();
  const deadline = g.k.g.startedAt + 47400;
  let grabbedComet = false;
  while (g.now() < deadline - 400) {
    if (!grabbedComet && g.k.g.targets.some(o => o.kind === 'comet' && o.x >= 0 && o.x <= 1280)) {
      g.hit('comet');
      grabbedComet = true;
    } else if (g.k.g.targets.some(o => o.kind === 'puff')) g.hit();
    g.tick(200);
  }
  assert.ok(grabbedComet && g.sounds.includes('comet'), 'the scoring path triggered a real comet effect');
  g.tick(deadline - 1 - g.now());
  assert.equal(g.k.state, 'play');
  g.tick(1);
  assert.equal(g.k.state, 'entry');
  assert.ok(g.k.g.result.score > 0);
  assert.equal(g.scores.length, 0, 'the score waits for initials');
});

test('NEXT PILOT starts with empty initials and no previous result', () => {
  const g = game();
  g.finishByIdle();
  g.save();
  g.tick(700);
  g.press('NEXT PILOT');
  assert.equal(g.k.state, 'play');
  assert.equal(g.k.initials.trim(), '');
  assert.equal(g.k.lastEntry, null);
  assert.equal(g.scores.length, 1);
});

test('Enter uses the same clean booth handoff and the result lock stops rapid input', () => {
  const g = game();
  g.finishByIdle();
  g.save('JET');
  g.key('Enter');
  assert.equal(g.k.state, 'results', 'a rapid second press cannot skip the result');
  g.tick(700);
  g.key('Enter');
  assert.equal(g.k.state, 'play');
  assert.equal(g.k.initials.trim(), '');
  assert.equal(g.k.lastEntry, null);
});

test('a long frame stall releases an untouched booth turn without saving it', () => {
  const g = game();
  g.k.start();
  g.tick(15000);
  assert.equal(g.k.state, 'attract');
  assert.equal(g.k.g, null);
  assert.equal(g.scores.length, 0);
});

test('initials and result idle timers include time lost to a stalled frame', () => {
  const g = game();
  g.finishByIdle();
  g.tick(31000);
  assert.equal(g.k.state, 'attract');
  assert.equal(g.scores.length, 1);
  assert.equal(g.scores[0].name, '???');
  g.finishByIdle();
  g.save('SKY');
  g.tick(21000);
  assert.equal(g.k.state, 'attract');
  assert.equal(g.scores.length, 2);
  assert.equal(g.k.lastEntry, null);
});

test('hiding the document cancels an unfinished run and clears its live row', () => {
  const g = game();
  g.start();
  g.hit();
  g.hide();
  assert.equal(g.k.state, 'attract');
  assert.equal(g.k.g, null);
  assert.equal(g.scores.length, 0);
  assert.equal(g.messages.at(-1).off, true);
  assert.ok(g.sounds.includes('stopMusic'));
});

test('a click after the deadline cannot score while the next animation frame is delayed', () => {
  const g = game();
  g.start();
  g.hit();
  g.tick(200);
  const target = g.k.g.targets.find(o => o.kind === 'puff');
  assert.ok(target);
  const hits = g.k.g.hits;
  g.jumpWithoutFrame(g.k.g.startedAt + 47401 - g.now());
  g.pointer(target.x, target.y);
  assert.equal(g.k.state, 'entry');
  assert.equal(g.k.g.hits, hits);
});
