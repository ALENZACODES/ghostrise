import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { ANON, cleanSky, RULESET } from '../js/rules.js';
import { Store, today as calendarDay } from '../js/store.js';
import { BUILD, HOME } from '../js/build.js';

// Run the board's actual rendering and event handlers with the real score store. The DOM and
// QR drawing surface are small doubles; these checks make no claim about browser layout.
const source = readFileSync(new URL('../js/board.js', import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/gm, '');
let boards = 0;
const disk = new Map();
globalThis.localStorage = {
  getItem: key => disk.get(key) ?? null,
  setItem: (key, value) => disk.set(key, String(value)),
  removeItem: key => disk.delete(key)
};

function element() {
  const classes = new Set();
  const node = {
    children: [], dataset: {}, style: {}, textContent: '', hidden: false, disabled: false,
    className: '', listeners: new Map(),
    classList: {
      add: name => classes.add(name), remove: name => classes.delete(name),
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); }
    },
    appendChild(child) { this.children.push(child); return child; },
    replaceChildren(...children) { this.children = children; },
    addEventListener(type, fn) { this.listeners.set(type, fn); },
    getBoundingClientRect: () => ({ top: 0 }),
    getContext: () => ({ fillRect() {} }),
    setAttribute() {}, click() {}
  };
  Object.defineProperty(node, 'innerHTML', { set() { this.children = Array.from({ length: 4 }, element); } });
  return node;
}

function board({ sky = 'ALPHA', staff = false, scores = [] } = {}) {
  Store.ns = '.board' + (++boards);
  Store.invalidate();
  Store._save(scores);
  let day = calendarDay(), listener = null, encoded = '', timer = 0;
  const elements = new Map(), timers = new Map(), confirmations = [];
  const get = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const relay = { expected: false, detect: async () => false, queued: 0, lastError: '' };
  const sandbox = {
    Store, Relay: relay, ANON, cleanSky, RULESET, BUILD, HOME,
    Turns: { summary: () => ({ started: 0, medianReady: 0, lastHour: 0 }) },
    today: () => day, onChange: fn => { listener = fn; },
    qrMatrix: link => { encoded = link; return [[true]]; },
    location: { search: (sky ? '?sky=' + sky : '?') + (staff ? '&staff' : '') },
    document: { getElementById: get, createElement: element, body: element() },
    navigator: {}, window: { isSecureContext: false }, URLSearchParams,
    setTimeout: fn => { timers.set(++timer, fn); return timer; },
    clearTimeout: id => timers.delete(id), setInterval: () => 0,
    addEventListener() {},
    confirm: message => { confirmations.push(message); return false; }
  };
  vm.runInNewContext(source + '\nglobalThis.boardTest = { render, onLive, models, resetDay };', sandbox, { filename: 'js/board.js' });
  return {
    ...sandbox.boardTest, get, relay, confirmations,
    message: msg => listener({ ns: Store.ns, ...msg }),
    link: () => new URL(encoded),
    setDay: value => { day = value; },
    live: more => sandbox.boardTest.onLive({ sky: sky || day, rules: RULESET, day,
      score: 500, left: 25, run: 45, phase: 1, combo: 4, mult: 1, place: 1,
      rival: 'JET', ahead: true, gap: 100, ...more })
  };
}

function entry(id, more = {}) {
  return { id, day: calendarDay(), ts: Date.now() - 5000, name: 'SKY', score: 600,
    acc: 90, rt: 400, bestRt: 300, combo: 5, storms: 0,
    sky: 'ALPHA', rules: RULESET, ...more };
}

test('the visible list, latest result, statistics and QR target use one sky and rules version', () => {
  const b = board({ scores: [
    entry('same01', { score: 600 }),
    entry('same02', { score: 800, ts: Date.now() - 4000, name: 'JET' }),
    entry('beta01', { sky: 'BETA', score: 9999, ts: Date.now() - 1000 }),
    entry('old001', { rules: 'sky-v1', score: 9998, ts: Date.now() - 500 }),
    entry('legacy', { sky: undefined, rules: undefined, score: 9997, ts: Date.now() })
  ] });
  assert.deepEqual(Array.from(b.models(), row => row.id), ['same02', 'same01']);
  assert.equal(b.get('lname').textContent, 'JET  #1');
  assert.equal(b.get('runs').textContent, 2);
  assert.match(b.get('date').textContent, /SKY ALPHA/);
  assert.equal(b.link().searchParams.get('sky'), 'ALPHA');
  assert.equal(b.link().searchParams.get('rules'), RULESET);
  assert.equal(b.link().searchParams.get('beat'), '800');
  assert.equal(b.link().searchParams.get('by'), 'JET');
  assert.match(b.get('hometext').textContent, /model pace/);
  assert.doesNotMatch(b.get('hometext').textContent, /best run/);
});

test('a board with only legacy or other-sky scores is empty and its code carries no score', () => {
  const b = board({ scores: [entry('legacy', { sky: undefined, rules: undefined }), entry('beta01', { sky: 'BETA' })] });
  assert.equal(b.models().length, 0);
  assert.equal(b.get('runs').textContent, 0);
  assert.equal(b.link().searchParams.has('beat'), false);
  assert.match(b.get('list').children[0].textContent, /No flights on this sky/);
});

test('live rows reject other skies, other rules, unversioned packets and previous days', () => {
  const b = board();
  for (const packet of [
    { sky: 'BETA' }, { rules: 'sky-v1' }, { sky: undefined, rules: undefined }, { day: '2020-01-01' }
  ]) {
    b.live(packet);
    assert.equal(b.models().some(row => row.live), false);
  }
  b.live();
  assert.equal(b.models().some(row => row.live), true);
  b.live({ sky: 'BETA', off: true });
  b.live({ rules: 'sky-v1', end: true, score: 9999 });
  assert.equal(b.models().find(row => row.live).name, 'NOW FLYING');
  assert.equal(b.get('lscore').textContent, '500');
  b.live({ off: true });
  assert.equal(b.models().some(row => row.live), false);
});

test('an unrelated score cannot clear the active row; a matching local save can', () => {
  const b = board();
  b.live();
  b.message({ type: 'score', entry: entry('beta01', { sky: 'BETA' }) });
  assert.equal(b.models().some(row => row.live), true);
  b.message({ type: 'sync', entry: entry('same01') });
  assert.equal(b.models().some(row => row.live), true, 'a finished score from another station does not end local play');
  b.message({ type: 'score', entry: entry('same02') });
  assert.equal(b.models().some(row => row.live), false);
});

test('the completed live row ranks only against this sky, with an earlier tied score first', () => {
  const b = board({ scores: [entry('same01', { score: 500 }), entry('beta01', { sky: 'BETA', score: 50000 })] });
  b.live({ place: 1 });
  b.live({ end: true, score: 500 });
  const row = b.models().find(row => row.live);
  assert.equal(row.rank, 2);
  assert.equal(row.name, 'LANDED');
  assert.equal(b.get('lname').textContent, '#2 TODAY');
});

test('the chase card identifies a modeled rival pace', () => {
  const b = board();
  b.live({ model: true });
  assert.equal(b.get('cname').textContent, 'JET (MODEL)');
  assert.match(b.get('lstats').textContent, /^Model pace/);
  b.live({ model: false });
  assert.equal(b.get('cname').textContent, 'JET');
  assert.doesNotMatch(b.get('lstats').textContent, /Model pace/);
});

test('midnight removes the previous day live row even for an unchanged named sky', () => {
  const b = board();
  b.live();
  b.setDay('2099-01-02');
  b.render();
  assert.equal(b.models().some(row => row.live), false);
});

test('relay snapshots follow the displayed sky and the clear dialog states all-skies scope', async () => {
  const b = board({ staff: true });
  assert.deepEqual({ ...b.relay.context() }, { sky: 'ALPHA', rules: RULESET });
  await b.resetDay();
  assert.match(b.confirmations[0], /ALL skies and rules versions for today/);
  assert.equal(b.get('home').hidden, true);
});

test('the default sky and relay query roll over together', () => {
  const b = board({ sky: '' });
  b.setDay('2099-01-02');
  b.render();
  assert.equal(b.link().searchParams.get('sky'), '2099-01-02');
  assert.equal(b.relay.context().sky, '2099-01-02');
});
