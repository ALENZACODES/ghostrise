import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as rules from '../js/rules.js';
import { qrMatrix } from '../js/qr.js';
import { Turns } from '../js/turns.js';
import { Store as LocalStore } from '../js/store.js';
import { HOME } from '../js/build.js';

// Execute the actual game loop and event handlers. Only browser drawing, sound and storage are
// replaced here; these checks do not test rendering or replace the real-browser booth checks.
// The rules, the turn log and the take-home code are the real modules.
const source = readFileSync(new URL('../js/game.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '');
const TODAY = '2026-12-14';
const NOON = new Date(2026, 11, 14, 12).getTime(); // the stepped clock starts at midday on that day
let games = 0;

function game({ search = '?booth', seed = 19, board = [], quiet = false, boardStore = null } = {}) {
  let now = 0, frame = null, day = TODAY;
  const windowEvents = new Map(), documentEvents = new Map(), canvasEvents = new Map();
  const scores = board.map((entry, i) => ({ acc: 90, rt: 400, bestRt: 300, combo: 10, storms: 0, sky: TODAY, rules: rules.RULESET, ...entry, id: 'seed' + i, day: entry.day ?? TODAY, ts: -1000 + i }));
  const messages = [], sounds = [], drawn = [];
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
  const today = () => day;
  const top = (day = today(), count = 10, context = null) => scores.filter(s => s.day === day && (!context || s.sky === context.sky && s.rules === context.rules))
    .sort((a, b) => b.score - a.score || a.ts - b.ts).slice(0, count);
  const store = boardStore || {
    ns: '', persistent: true,
    all: () => scores,
    _fresh: () => scores,
    top,
    rankOf: entry => top(entry.day, Infinity, entry.sky && entry.rules ? entry : null).findIndex(s => s.id === entry.id) + 1,
    rankFor: (score, day = today(), context = null) => top(day, Infinity, context).filter(s => s.score >= score).length + 1,
    countDay: (day = today(), context = null) => top(day, Infinity, context).length,
    add(entry) {
      const saved = { ...entry, id: 'test' + scores.length, day: entry.day || today(), ts: now };
      scores.push(saved);
      return saved;
    }
  };
  const turns = Object.create(Turns); // the real log, in a namespace of its own for this game
  const logName = '.game' + (++games);
  turns.ns = logName;
  const sfx = new Proxy({ muted: true }, {
    get: (target, key) => key in target ? target[key] : () => { sounds.push(key); }
  });
  const art = new Proxy({
    C: new Proxy({}, { get: () => '#ffffff' }),
    fit: (_ctx, _text, size) => size,
    text: (_ctx, text) => { if (!quiet) drawn.push(String(text)); },
    MIN_TEXT: 12, FONT: 'sans-serif'
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const math = Object.create(Math);
  math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const sandbox = {
    A: art, Sfx: sfx, R: rules, Store: store, Turns: turns, qrMatrix, HOME,
    Relay: { expected: false, detect: async () => false },
    BUILD: 'flow-test', today, live: message => messages.push(message),
    document, navigator: { webdriver: true },
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, isSecureContext: false,
    location: { search, origin: 'http://booth.test', pathname: '/' },
    performance: { now: () => now },
    Date: { now: () => NOON + now },
    URLSearchParams, Math: math,
    matchMedia: () => ({ matches: false }),
    addEventListener: (type, fn) => on(windowEvents, type, fn),
    requestAnimationFrame: fn => { frame = fn; return 1; },
    console: { error: error => { throw error; } }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(source, sandbox, { filename: 'js/game.js' });
  turns.ns = logName; // soak mode names its own log; each game here still keeps a separate one
  const k = sandbox.__ghostrise;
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
  // Pop a cloud 150 ms after it appears, five times a second, until the run ends on its own clock.
  function flyOut() {
    while (k.state === 'play') {
      tick(150);
      if (k.state === 'play' && k.g.targets.some(o => o.kind === 'puff')) hit();
      tick(50);
    }
    assert.equal(k.state, 'entry');
    tick(700);
  }
  function key(key, fields = {}) { emit(windowEvents, 'keydown', { key, ...fields }); }
  function save(name = 'SKY') {
    for (const letter of name) key(letter);
    press('SAVE SCORE');
    assert.equal(k.state, 'results');
  }
  return {
    k, scores, sounds, messages, drawn, turns, tick, pointer, press, hit, start, finishByIdle, flyOut, key, save,
    now: () => now,
    soak: () => sandbox.__soak,
    jumpWithoutFrame: ms => { now += ms; },
    setDay: next => { day = next; },
    resize(width, height) {
      sandbox.innerWidth = width; sandbox.innerHeight = height;
      emit(windowEvents, 'resize');
    },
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
  assert.equal(g.k.race, null);
  assert.equal(g.k.report, null);
  assert.equal(g.k.link, '');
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

test('held start and save keys cannot cross screens or postpone the booth idle reset', () => {
  const g = game();
  g.tick(16);
  for (const key of ['Enter', ' ']) g.key(key, { repeat: true });
  assert.equal(g.k.state, 'attract', 'a held key is not a new start action');
  g.finishByIdle();
  g.key('Enter', { repeat: true });
  assert.equal(g.k.state, 'entry', 'a held key cannot save the new initials screen');
  assert.equal(g.scores.length, 0);
  for (const letter of 'JET') g.key(letter);
  g.key('Enter');
  assert.equal(g.k.state, 'results');
  g.tick(700);
  for (const key of ['Enter', ' ', 'Escape']) g.key(key, { repeat: true });
  assert.equal(g.k.state, 'results', 'repeats still do nothing after the result lock has ended');
  assert.equal(g.scores.length, 1);
  g.tick(19000);
  g.key('Enter', { repeat: true });
  g.tick(400);
  assert.equal(g.k.state, 'attract', 'ignored repeats do not renew the idle timer');
  g.key('Enter', { repeat: true });
  assert.equal(g.k.state, 'attract');
  g.key('Enter');
  assert.equal(g.k.state, 'play', 'a fresh key press still starts the next flight');
  assert.equal(g.k.initials.trim(), '');
});

test('holding Backspace still lets a pilot correct initials', () => {
  const g = game();
  g.finishByIdle();
  for (const letter of 'JET') g.key(letter);
  for (let i = 0; i < 3; i++) g.key('Backspace', { repeat: true });
  assert.equal(g.k.initials.trim(), '');
  g.save('KAT');
  assert.equal(g.scores[0].name, 'KAT');
});

test('taps during the countdown are not shots, so an accidental double tap still frees the station', () => {
  const g = game();
  g.tick(16);
  g.pointer(640, 300);               // the tap that starts the turn
  assert.equal(g.k.state, 'play');
  g.tick(300);
  g.pointer(640, 300);               // the second half of a double tap lands in the countdown
  g.tick(1000);
  g.pointer(200, 400);               // and one more before GO
  assert.equal(g.k.g.shots, 0, 'nothing is counted before the run begins');
  g.tick(1101);                      // GO
  assert.equal(g.k.state, 'play');
  g.tick(8100);                      // nobody plays
  assert.equal(g.k.state, 'attract');
  assert.equal(g.scores.length, 0);
  assert.deepEqual(g.turns.all().map(turn => [turn.out, turn.score, turn.again]), [['untouched', 0, false]]);
});

test('a booth station gives fans no sound control; outside booth mode the M key and a button toggle it', () => {
  const booth = game();
  booth.tick(16);
  assert.equal(booth.k.buttons.some(b => b.label.startsWith('SND')), false, 'no sound button on the booth title');
  for (const key of ['m', 'M']) booth.key(key);
  assert.equal(booth.sounds.includes('setMuted'), false, 'the M key does nothing on a booth title');
  booth.finishByIdle();
  assert.equal(booth.k.buttons.some(b => b.label.startsWith('SND')), false, 'no sound button beside the initials');
  booth.key('m');
  assert.equal(booth.k.initials.trim(), 'M', 'on the initials screen M is a letter');
  booth.press('SAVE SCORE');
  booth.tick(700);
  assert.equal(booth.k.buttons.some(b => b.label.startsWith('SND')), false, 'no sound button on the booth results');
  booth.key('M');
  assert.equal(booth.sounds.includes('setMuted'), false);
  assert.equal(booth.k.state, 'results', 'and M is not a handoff key');

  const home = game({ search: '' });
  home.tick(16);
  home.key('m');
  assert.equal(home.sounds.filter(sound => sound === 'setMuted').length, 1);
  home.press('SND OFF');             // the sound double starts muted
  assert.equal(home.sounds.filter(sound => sound === 'setMuted').length, 2);
  assert.equal(home.k.state, 'attract', 'the sound button does not start a flight');
});

test('Escape leaves the results for a clean title, and the turn log does not call it a handoff', () => {
  const g = game();
  g.finishByIdle();
  g.save('JET');
  g.key('Escape');
  assert.equal(g.k.state, 'results', 'the result lock covers Escape too');
  g.tick(700);
  g.key('Escape');
  assert.equal(g.k.state, 'attract');
  assert.equal(g.k.initials.trim(), '');
  assert.equal(g.k.lastEntry, null);
  assert.equal(g.k.climb, null);
  assert.equal(g.messages.at(-1).off, true, 'the second screen is told the station is free');
  assert.equal(g.scores.length, 1, 'the saved score stays on the board');
  assert.deepEqual(g.turns.all().map(turn => [turn.out, turn.again]), [['saved', false]]);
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

// ----- one sky for every pilot -----
// Six FLICK clouds for a pilot who waits `wait` ms before each pop.
function flickSpots(wait, options) {
  const g = game(options);
  g.start();
  const seen = [];
  for (let i = 0; i < 6; i++) {
    const cloud = g.k.g.targets.find(o => o.kind === 'puff');
    assert.ok(cloud, 'cloud ' + i);
    seen.push([Math.round(cloud.x), Math.round(cloud.y)]);
    g.tick(wait);
    g.pointer(cloud.x, cloud.y);
    g.tick(40);
  }
  assert.equal(g.k.g.hits, 6);
  return seen;
}

test('a fast pilot and a slow pilot meet the same clouds in the same places', () => {
  const fast = flickSpots(120, { seed: 3 }), slow = flickSpots(900, { seed: 77 });
  assert.deepEqual(slow, fast);
  assert.equal(new Set(fast.map(String)).size, 6, 'six different spots');
});

test('a sky named in the link replaces today\'s, for every station opened with it', () => {
  const today = flickSpots(200), finals = flickSpots(200, { search: '?booth&sky=finals' });
  assert.notDeepEqual(finals, today);
  assert.deepEqual(flickSpots(350, { search: '?booth&sky=FINALS', seed: 5 }), finals);
  assert.equal(game({ search: '?booth&sky=finals' }).k.sky, 'FINALS');
  assert.equal(game().k.sky, TODAY);
});

test('each phase keeps the same anchors and initial drift despite different hit timing and click positions', () => {
  const flight = (wait, offset) => {
    const g = game({ search: '?sky=FINALS', seed: wait });
    g.start();
    const seen = [new Map(), new Map(), new Map()], storms = new Map();
    while (g.k.state === 'play' && g.k.g.t < 44) {
      const run = g.k.g;
      for (const cloud of run.targets) {
        if (cloud.kind === 'comet') continue;
        const list = cloud.kind === 'storm' ? storms : seen[cloud.phase];
        if (!list.has(cloud.number)) list.set(cloud.number, [cloud.anchor.x, cloud.anchor.y, cloud.vx, cloud.vy]);
      }
      const puff = run.targets.find(o => o.kind === 'puff' && (run.t - o.born) * 1000 >= wait);
      if (puff) g.pointer(puff.x + puff.r * offset, puff.y);
      g.tick(25);
    }
    assert.ok(seen.every(phase => phase.size >= 6));
    assert.ok(storms.size >= 6);
    return [...seen, storms].map(phase => Array.from({ length: 6 }, (_, i) => phase.get(i)));
  };
  assert.deepEqual(flight(700, -0.3), flight(150, 0.3));
});

test('resizing during play cancels the changed field without putting it on the board', () => {
  const g = game();
  g.start();
  g.hit();
  g.resize(1600, 900);
  assert.equal(g.k.state, 'attract');
  assert.equal(g.k.g, null);
  assert.equal(g.scores.length, 0);
  assert.equal(g.turns.all()[0].out, 'resized');
  assert.equal(g.messages.at(-1).off, true);
  assert.equal(g.messages.at(-1).sky, TODAY);
  assert.equal(g.messages.at(-1).rules, rules.RULESET);
});

test('a fullscreen size change during the countdown is allowed before any targets appear', () => {
  const g = game();
  g.k.start();
  g.tick(300);
  g.resize(1600, 900);
  assert.equal(g.k.state, 'play');
  assert.equal(g.k.g.targets.length, 0);
  g.tick(2200);
  assert.equal(g.k.state, 'play');
  assert.equal(g.k.g.targets[0].kind, 'puff');
  assert.equal(g.turns.all().length, 0);
});

test('storms and comets come from the sky too: two runs see the same schedule', () => {
  const flight = seed => {
    const g = game({ search: '', seed }); // outside booth mode a quiet pilot is not sent home
    g.start();
    const storms = [...g.k.g.storms];
    g.hit();
    let comet = null;
    while (!comet && g.k.g.t < 12) { g.tick(100); comet = g.k.g.targets.find(o => o.kind === 'comet'); }
    assert.ok(comet, 'the first comet arrives just before second 10');
    return { storms, fromLeft: comet.vx > 0, y: comet.y, at: g.k.g.t };
  };
  const a = flight(1), b = flight(999);
  assert.deepEqual(a, b);
  assert.deepEqual(a.storms, rules.skyStorms(TODAY, 45));
  const planned = rules.skyComet(TODAY, 0);
  assert.equal(a.fromLeft, planned.fromLeft);
  assert.ok(Math.abs(a.y - (160 + planned.height * 360)) < 8, 'height from the sky, within one frame of drift');
  assert.ok(a.at > 9.9 && a.at < 10.1);
});

// ----- ghost race -----
// The field lives in the game's own context, so its names are copied out before comparing.
const names = g => Array.from(g.k.g.field, ghost => ghost.name);
test('the first flight of the day races Nim, and its saved score keeps a flat 15-sample pace', () => {
  const g = game();
  g.start();
  assert.equal(g.k.g.mode, 'house');
  assert.deepEqual(names(g), ['NIM']);
  g.flyOut();
  g.save('ACE');
  const saved = g.scores[0];
  for (const [field, value] of Object.entries(saved)) assert.ok(['string', 'number'].includes(typeof value), field + ' must be flat for the relay');
  const pace = rules.unpackPace(saved.pace);
  assert.equal(pace.length, rules.PACE_POINTS);
  assert.equal(pace.at(-1), saved.score);
  assert.ok(pace[0] > 0 && pace[0] < saved.score);
  assert.equal(g.k.race.mode, 'house');
  assert.equal(g.scores.some(s => s.name === 'NIM'), false, 'the host never goes on the board');
});

test('the next pilot races that run as a recorded ghost', () => {
  const g = game();
  g.finishByIdle();
  g.save('ACE');
  g.tick(700);
  g.press('NEXT PILOT');
  const field = g.k.g.field;
  assert.equal(g.k.g.mode, 'field');
  assert.equal(field.length, 1);
  assert.equal(field[0].name, 'ACE');
  assert.equal(field[0].recorded, true);
  assert.equal(field[0].pace.at(-1), g.scores[0].score);
});

test('the game races and ranks only the selected sky and course revision', () => {
  const g = game({ search: '?booth&sky=FINALS', board: [
    { name: 'OLD', score: 900000, sky: 'FINALS', rules: 'sky-v1' },
    { name: 'DAY', score: 800000 },
    { name: 'ARC', score: 700000, sky: undefined, rules: undefined },
    { name: 'NEW', score: 1, sky: 'FINALS' }
  ] });
  g.start();
  assert.deepEqual(names(g), ['NEW']);
  g.hit();
  g.tick(10001);
  g.tick(700);
  assert.ok(g.drawn.some(text => text.includes('#1 OF 2 ON THIS SKY')));
  g.save('SKY');
  assert.equal(g.k.lastEntry.sky, 'FINALS');
  assert.equal(g.k.lastEntry.rules, rules.RULESET);
  assert.equal(g.k.Store.rankOf(g.k.lastEntry), 1);
  assert.equal(g.scores.length, 5, 'other skies and older records remain in the archive');
  assert.ok(g.messages.every(message => message.sky === 'FINALS' && message.rules === rules.RULESET));
  assert.deepEqual({ ...g.k.Relay.context() }, { sky: 'FINALS', rules: rules.RULESET });
});

test('a flight crossing midnight keeps its start day and sky, then the next flight uses the new day', () => {
  const g = game();
  g.start();
  g.hit();
  g.setDay('2026-12-15');
  g.tick(10001);
  g.tick(700);
  g.save('SKY');
  assert.equal(g.k.lastEntry.day, TODAY);
  assert.equal(g.k.lastEntry.sky, TODAY);
  assert.equal(g.k.Store.rankOf(g.k.lastEntry), 1);
  assert.equal(g.messages.filter(message => message.end).at(-1).day, TODAY);
  g.tick(700);
  g.press('NEXT PILOT');
  assert.equal(g.k.g.day, '2026-12-15');
  assert.equal(g.k.g.sky, '2026-12-15');
  assert.equal(g.k.g.mode, 'house');
});

test('a race starts at the back, calls places only after three seconds and ends on the board rank', () => {
  // Two ghosts that scored everything in their first seconds, and one nobody will catch.
  const early = score => rules.packPace(Array(rules.PACE_POINTS).fill(score));
  const g = game({ board: [{ name: 'AAA', score: 20000, pace: early(20000) }, { name: 'BBB', score: 60000, pace: early(60000) }, { name: 'CCC', score: 900000 }] });
  g.start();
  assert.equal(g.k.g.mode, 'field');
  assert.equal(g.k.g.field.length, 3);
  assert.equal(g.k.g.race, null, 'no place is called before the first pace sample');
  g.flyOut();
  const live = g.messages.filter(m => m.place > 0);
  assert.ok(live.length > 100, 'the second screen hears the place all run long');
  assert.ok(live.every(m => m.of === 4 && typeof m.rival === 'string' && m.rival.length > 0));
  assert.equal(live[0].place, 4, 'last of four when places are first called');
  assert.deepEqual([...new Set(live.map(m => m.place))], [4, 3, 2], 'then past AAA, then past BBB');
  assert.equal(g.messages.filter(m => !m.end && !m.off && m.left > 42.2).every(m => m.place === 0), true);
  const result = g.k.g.result, race = g.k.race;
  assert.equal(race.place, g.k.Store.rankFor(result.score));
  assert.equal(race.of, 4);
  assert.equal(race.place, 2, 'ahead of two ghosts, behind the 900,000 one');
  assert.equal(race.chase.name, 'CCC');
  assert.equal(race.chase.gap, 900000 - result.score);
  assert.equal(race.behind.name, 'BBB');
  assert.ok(g.sounds.includes('pass'), 'a new best place is heard');
  g.save('NEW');
  assert.equal(g.k.Store.rankOf(g.k.lastEntry), 2);
});

test('a challenge link races one ghost on the link\'s sky; a booth station ignores it', () => {
  const pace = rules.closePace([100, 400, 900, 1500], 2100);
  const code = rules.ghostCode('JET', 2100, pace);
  const g = game({ search: '?sky=2026-12-01&rules=' + rules.RULESET + '&ghost=' + code });
  g.start();
  assert.equal(g.k.g.mode, 'duel');
  assert.equal(g.k.g.sky, '2026-12-01');
  assert.deepEqual(names(g), ['JET']);
  assert.equal(g.k.g.field[0].score, 2100);
  g.flyOut();
  assert.equal(g.k.race.mode, 'duel');
  assert.equal(g.k.race.label, "JET'S GHOST");
  assert.equal(g.messages.filter(m => m.rival === 'JET').every(m => m.place === 0), true, 'a duel is not a place on the board');
  const booth = game({ search: '?booth&ghost=' + code });
  booth.start();
  assert.equal(booth.k.g.mode, 'house');
  const older = game({ search: '?beat=5000&by=kat' });
  older.start();
  assert.deepEqual(names(older), ['KAT']);
  assert.equal(older.k.g.field[0].score, 5000);
  assert.equal(older.k.g.field[0].recorded, false);
});

test('an unversioned, changed-course or damaged recorded ghost is declined with a visible notice', () => {
  const code = rules.ghostCode('JET', 2100, rules.modelPace(2100));
  for (const query of ['ghost=' + code, 'rules=sky-v1&ghost=' + code, 'rules=' + rules.RULESET + '&ghost=broken']) {
    const g = game({ search: '?sky=FINALS&' + query });
    g.tick(16);
    assert.ok(g.drawn.some(text => /Ghost unavailable for this course/.test(text)));
    g.start();
    assert.equal(g.k.g.mode, 'house');
    assert.deepEqual(names(g), ['NIM']);
  }
  const missingSky = game({ search: '?rules=' + rules.RULESET + '&ghost=' + code });
  missingSky.start();
  assert.equal(missingSky.k.g.mode, 'house', 'a recorded ghost must name its sky');
});

test('a score-only challenge is labelled as a model pace in the game and live messages', () => {
  const g = game({ search: '?beat=5000&by=kat' });
  g.tick(16);
  assert.ok(g.drawn.some(text => /model pace to that score/.test(text)));
  g.start();
  g.flyOut();
  assert.equal(g.k.race.label, "KAT'S MODEL PACE");
  const raced = g.messages.filter(message => message.rival === 'KAT');
  assert.ok(raced.length > 0);
  assert.ok(raced.every(message => message.model === true));
});

test('matching Nim or a linked pace is shown as a tie, never as finishing zero points behind', () => {
  const code = rules.ghostCode('ACE', 2100, rules.modelPace(2100));
  for (const [search, label] of [
    ['?booth', 'NIM'],
    ['?sky=FINALS&rules=' + rules.RULESET + '&ghost=' + code, "ACE'S GHOST"],
    ['?beat=5000&by=kat', "KAT'S MODEL PACE"]
  ]) {
    const g = game({ search });
    g.start();
    g.hit();
    g.k.g.score = g.k.g.field[0].score; // an exact-tie end state
    g.tick(g.k.g.startedAt + 47400 - g.now());
    assert.equal(g.k.state, 'entry');
    g.tick(700);
    g.save('JET');
    g.drawn.length = 0;
    g.tick(16);
    assert.ok(g.drawn.includes('LEVEL WITH ' + label + '. FLY IT AGAIN.'), label);
    assert.equal(g.drawn.some(text => text.includes('FINISHED 0 AHEAD')), false);
  }
});

test('the results carry a flight report and a take-home link that reads back as this run', () => {
  const g = game();
  g.start();
  g.flyOut();
  const report = g.k.report;
  assert.match(report.flick.line, /^\d+ ms median$/);
  assert.match(report.track.line, /^\d+% of shots landed$/);
  assert.match(report.storm.line, /^\d+ storms? hit, \d+ dodged$/);
  for (const phase of [report.flick, report.track, report.storm]) assert.ok(phase.pips >= 1 && phase.pips <= 5);
  assert.ok(report.tip.length > 10);
  g.save('SKY');
  assert.ok(g.k.link.startsWith(HOME + '?sky=' + TODAY + '&rules=' + rules.RULESET + '&ghost='));
  assert.equal(new URL(g.k.link).searchParams.get('rules'), rules.RULESET);
  const ghost = rules.readGhost(new URL(g.k.link).searchParams.get('ghost'));
  assert.equal(ghost.name, 'SKY');
  assert.equal(ghost.score, g.scores[0].score);
  assert.ok(qrMatrix(g.k.link), 'the link fits the code drawn on the results screen');
  g.tick(100); // one frame of the results screen with the code on it
  assert.equal(g.k.state, 'results');
});

test('the real loop reports reached phases with no shots separately from unplayed phases', () => {
  const g = game({ search: '' });
  g.start();
  g.hit();
  while (g.k.state === 'play') g.tick(100);
  assert.equal(g.k.state, 'entry');
  assert.equal(g.k.report.track.line, 'no shots taken');
  assert.match(g.k.report.storm.line, /^\d+ dodged; no shots$/);
  assert.equal(g.k.report.track.pips, 0);
  assert.equal(g.k.report.storm.pips, 0);
});

// ----- booth turn log -----
test('the turn log times a saved turn and marks a handoff straight from the results', () => {
  const g = game();
  g.finishByIdle();
  g.save('SKY');
  assert.equal(g.turns.all().length, 0, 'the turn is still open while its result is on screen');
  g.tick(3000);
  g.press('NEXT PILOT');
  const [first] = g.turns.all();
  assert.equal(first.out, 'saved');
  assert.equal(first.again, true);
  assert.equal(first.score, g.scores[0].score);
  assert.ok(first.result > 12000 && first.result < 14500, 'countdown, eleven seconds of play, initials: ' + first.result);
  assert.equal(first.ready - first.result, 3000);
  assert.equal(JSON.stringify(first).includes('SKY'), false);
});

test('the turn log tells a walk-away, an empty run, a hidden window and abandoned initials apart', () => {
  const g = game();
  g.k.start();
  g.tick(2401);
  g.tick(8200);                      // nobody touches it
  assert.equal(g.k.state, 'attract');
  g.start();
  g.pointer(20, 700);                // one click into empty sky
  g.tick(10001);
  assert.equal(g.k.state, 'attract');
  g.start();
  g.hit();
  g.hide();                          // staff switch windows mid-run
  g.finishByIdle();
  g.tick(31000);                     // the fan leaves the initials screen
  assert.equal(g.k.state, 'attract');
  assert.deepEqual(g.turns.all().map(t => [t.out, t.again]), [['untouched', false], ['no-hits', false], ['hidden', false], ['unnamed', false]]);
  assert.deepEqual(g.turns.all().map(t => t.result > 0), [false, false, false, true]);
  const summary = g.turns.summary(TODAY, NOON + g.now());
  assert.equal(summary.started, 4);
  assert.equal(summary.played, 1);
});

test('manual blank or filtered initials are confirmed saves; abandoned entry is an idle save', () => {
  const g = game();
  g.finishByIdle();
  g.save('');
  assert.equal(g.scores.at(-1).name, rules.ANON);
  g.tick(21000);
  g.finishByIdle();
  g.save('ASS');
  assert.equal(g.scores.at(-1).name, rules.ANON);
  g.tick(21000);
  g.finishByIdle();
  g.tick(31000);
  assert.equal(g.scores.at(-1).name, rules.ANON);
  assert.deepEqual(g.turns.all().map(turn => turn.out), ['saved', 'saved', 'unnamed']);
  assert.equal(g.scores.length, 3);
});

test('the same initials on two saves in a row are marked as a likely replay, without storing them', () => {
  const g = game();
  g.finishByIdle();
  g.save('JET');
  g.tick(700);
  g.press('NEXT PILOT');
  g.tick(2601);
  g.hit();
  g.tick(10001);
  g.tick(700);
  g.save('JET');
  g.tick(700);
  g.press('NEXT PILOT');
  g.tick(2601);
  g.hit();
  g.tick(10001);
  g.tick(700);
  g.save('KAT');
  g.tick(21000);
  assert.deepEqual(g.turns.all().map(t => [t.out, t.repeat, t.again]), [['saved', false, true], ['saved', true, true], ['saved', false, false]]);
});

// ----- the climb -----
test('a booth title shows the climb for this sky and rules; outside booth mode it stays off the screen', () => {
  const empty = game();
  empty.tick(16);
  assert.ok(empty.drawn.includes('THE CLIMB STARTS WITH YOU. EVERY POINT LIFTS THE WHOLE BOOTH.'));
  const busy = game({ board: [
    { name: 'AAA', score: 30000 }, { name: 'BBB', score: 31000 },
    { name: 'OLD', score: 900000, rules: 'sky-v1' }, { name: 'OTH', score: 900000, sky: 'OTHER' },
    { name: 'ARC', score: 900000, sky: undefined, rules: undefined }, { name: 'YDA', score: 900000, day: '2026-12-13' }
  ] });
  busy.tick(16);
  assert.ok(busy.drawn.includes('THE CLIMB: 61,000. 39,000 TO THE NEXT LAYER: THUNDERHEADS.'), 'other skies, rules, days and untagged scores lift nothing here');
  const home = game({ search: '', board: [{ name: 'AAA', score: 30000 }] });
  home.tick(16);
  assert.equal(home.drawn.some(text => text.includes('THE CLIMB')), false);
});

test('a booth flight reports its lift for the climb, and the next start clears it', () => {
  const g = game({ board: [{ name: 'AAA', score: 10000 }] });
  g.finishByIdle();
  g.save('SKY');
  const score = g.scores.at(-1).score;
  assert.ok(score > 0);
  assert.equal(g.k.climb.gain, score);
  assert.equal(g.k.climb.broke, '');
  assert.equal(g.k.climb.to.total, 10000 + score);
  assert.equal(g.sounds.includes('layer'), false);
  g.drawn.length = 0;
  g.tick(100);
  const line = '+' + score.toLocaleString('en-US') + ' FOR THE CLIMB. ' + (40000 - score).toLocaleString('en-US') + ' TO CLOUD DECK.';
  assert.ok(g.drawn.includes(line), line);
  g.tick(700);
  g.press('NEXT PILOT');
  assert.equal(g.k.climb, null);
  assert.equal(g.k.since, null);
});

test('the flight that carries the booth into a layer is told so, with a sound of its own', () => {
  const g = game({ board: [{ name: 'AAA', score: 49990 }] });
  g.finishByIdle();
  g.save('SKY');
  assert.ok(g.scores.at(-1).score >= 60, 'one popped cloud is worth at least 60 points');
  assert.equal(g.k.climb.broke, 'CLOUD DECK');
  assert.ok(g.sounds.includes('layer'));
  g.drawn.length = 0;
  g.tick(100);
  assert.ok(g.drawn.some(text => /^\+\d+ LIFTS THE BOOTH TO A NEW LAYER: CLOUD DECK\.$/.test(text)));
  g.tick(21000); // the fan walks off: the next title screen shows the new altitude and nothing of them
  assert.equal(g.k.state, 'attract');
  assert.equal(g.k.climb, null);
  g.drawn.length = 0;
  g.tick(16);
  assert.ok(g.drawn.some(text => /^THE CLIMB: 50,\d{3}\. .* TO THE NEXT LAYER: THUNDERHEADS\.$/.test(text)));
});

test('a full store reports the real net climb change without re-awarding an existing layer', () => {
  for (const evicted of [100, 300, 1000]) {
    const store = Object.create(LocalStore);
    store.ns = '.game-cap' + (++games);
    store.invalidate();
    const first = Date.now() - 4000000;
    store._save(Array.from({ length: store.cap }, (_, i) => ({
      id: 'cap' + i.toString(36).padStart(4, '0'), name: 'OLD',
      day: TODAY, sky: TODAY, rules: rules.RULESET, ts: first + i * 1000,
      score: i === 0 ? evicted : i <= 10 ? 4990 : 0
    })));
    const before = rules.climbOf(store.all()).total;
    assert.equal(before, 49900 + evicted);
    const g = game({ boardStore: store });
    g.finishByIdle();
    g.save('NEW');
    const score = g.k.lastEntry.score;
    assert.equal(score, 300);
    assert.equal(store.all().length, store.cap);
    assert.equal(store.all().some(entry => entry.id === 'cap0000'), false, 'the real store evicts the old unprotected flight');
    assert.equal(g.k.climb.to.total, 49900 + score);
    assert.equal(g.k.climb.gain, score - evicted);
    assert.equal(g.k.climb.broke, '', 'the climb had reached CLOUD DECK before the save');
    assert.equal(g.sounds.includes('layer'), false);
    g.drawn.length = 0;
    g.tick(16);
    const change = score > evicted ? 'UP ' + (score - evicted) : score < evicted ? 'DOWN ' + (evicted - score) : 'UNCHANGED';
    assert.ok(g.drawn.includes('CLIMB ' + change + '. BOARD TOTAL 50,200.'), change);
    assert.equal(g.drawn.some(text => text.includes('LIFTS THE BOOTH TO A NEW LAYER')), false);
  }
});

test('a climb save refreshes completed storage writes before measuring the before total', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const disk = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => disk.get(key) ?? null,
    setItem: (key, value) => disk.set(key, String(value))
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const store = Object.create(LocalStore);
  store.ns = '.game-refresh' + (++games);
  store.invalidate();
  const entry = { id: 'first1', name: 'OLD', day: TODAY, sky: TODAY, rules: rules.RULESET, ts: Date.now() - 10000, score: 49000 };
  store._save([entry]);
  const g = game({ boardStore: store });
  g.finishByIdle();
  assert.equal(store.top(TODAY, Infinity, entry).length, 1, 'the play window has cached the earlier board');
  disk.set(store.key(), JSON.stringify([entry, { ...entry, id: 'later2', name: 'NEW', ts: entry.ts + 1000, score: 1000 }]));
  g.save('JET');
  assert.equal(g.k.climb.gain, g.k.lastEntry.score, 'the already-written score belongs to the before total');
  assert.equal(g.k.climb.to.total, 50000 + g.k.lastEntry.score);
  assert.equal(g.k.climb.broke, '');
  assert.equal(g.sounds.includes('layer'), false, 'the earlier save had already reached this layer');
});

test('a saved zero-point flight leaves the climb unchanged and claims no positive lift', () => {
  const g = game({ board: [{ name: 'OLD', score: 10000 }] });
  g.start();
  g.hit();
  g.k.g.score = 0; // a popped cloud's points can be cancelled by a storm
  g.tick(10001);
  g.tick(700);
  g.save('JET');
  assert.equal(g.k.lastEntry.score, 0);
  assert.equal(g.k.climb.gain, 0);
  assert.equal(g.k.climb.broke, '');
  assert.equal(g.sounds.includes('layer'), false);
  g.drawn.length = 0;
  g.tick(16);
  assert.ok(g.drawn.includes('CLIMB UNCHANGED. 40,000 TO CLOUD DECK.'));
  assert.equal(g.drawn.some(text => text.includes('+0 FOR THE CLIMB')), false);
});

test('a walk-away saved as ??? still lifts the climb, and its lift does not wait on the title screen', () => {
  const g = game({ board: [{ name: 'AAA', score: 10000 }] });
  g.finishByIdle();
  g.tick(31000);
  assert.equal(g.k.state, 'attract');
  assert.equal(g.scores.at(-1).name, '???');
  assert.equal(g.k.climb, null);
  g.drawn.length = 0;
  g.tick(16);
  const total = 10000 + g.scores.at(-1).score;
  assert.ok(g.drawn.some(text => text.startsWith('THE CLIMB: ' + total.toLocaleString('en-US') + '. ')));
});

// ----- coming back -----
test('a returning pilot sees the change since the last flight under the same initials', () => {
  const g = game();
  const fly = wait => { g.tick(wait); g.hit(); g.tick(10001); assert.equal(g.k.state, 'entry'); g.tick(700); };
  g.start();
  fly(300);
  g.save('JET');
  assert.equal(g.k.since, null, 'a first flight has nothing to compare');
  g.tick(700);
  g.press('NEXT PILOT');
  g.tick(2601);
  fly(600);
  g.save('KAT');
  assert.equal(g.k.since, null, 'other initials are another pilot');
  g.tick(700);
  g.press('NEXT PILOT');
  g.tick(2601);
  fly(200);
  g.save('JET');
  const [first, , again] = g.scores;
  assert.ok(first.rt > again.rt && again.rt >= 120, 'a quicker flick the second time: ' + first.rt + ' then ' + again.rt);
  assert.ok(again.score > first.score);
  assert.equal(g.k.since.name, 'JET');
  assert.equal(g.k.since.flight, 2);
  assert.equal(g.k.since.score, again.score - first.score);
  assert.equal(g.k.since.flick, again.rt - first.rt);
  assert.equal(g.k.since.best, true);
  g.drawn.length = 0;
  g.tick(100);
  const line = 'FLIGHT 2 AS JET: +' + (again.score - first.score) + ' ON THE LAST ONE. FLICK ' + (first.rt - again.rt) + ' MS QUICKER.';
  assert.ok(g.drawn.includes(line), line);
});

test('outside booth mode a flight has no climb line, and a slower return is said plainly', () => {
  const g = game({ search: '', board: [{ name: 'SKY', score: 500000, rt: 300 }] });
  g.start();
  g.flyOut();
  g.save('SKY');
  assert.equal(g.k.climb, null);
  const mine = g.scores.at(-1);
  assert.equal(g.k.since.flight, 2);
  assert.equal(g.k.since.best, false);
  g.drawn.length = 0;
  g.tick(100);
  assert.equal(g.drawn.some(text => text.includes('THE CLIMB') || text.includes('LIFTS THE BOOTH')), false);
  const slower = mine.rt - 300;
  const flick = slower > 0 ? 'FLICK ' + slower + ' MS SLOWER' : slower < 0 ? 'FLICK ' + -slower + ' MS QUICKER' : 'SAME FLICK TIME';
  const line = 'FLIGHT 2 AS SKY: ' + (500000 - mine.score).toLocaleString('en-US') + ' UNDER THE LAST ONE. ' + flick + '.';
  assert.ok(g.drawn.includes(line), line);
});

// ----- a booth day on a stepped clock -----
// The bot that tools/soak.py drives in a real browser also runs here: it taps and walks away,
// leaves the initials screen alone, double-clicks SAVE SCORE and lets the results time out, and
// counts a fault whenever the booth does anything else. Here the clock is stepped and drawing is
// replaced by doubles, so hours of booth time pass in seconds. It checks the loop's state from
// one fan to the next over a whole day; it says nothing about frame rate or memory in a browser.
// GHOSTRISE_DAY_HOURS sets the length (default 1; 8 is a full booth day and takes under a minute).
test('a simulated booth day: turn after turn with no fault and nothing left behind', t => {
  const hours = Number(process.env.GHOSTRISE_DAY_HOURS) || 1;
  const g = game({ search: '?booth&soak', seed: 2026, quiet: true });
  const step = 33; // whole milliseconds, as a browser's Date.now() gives them: the turn log refuses anything else
  for (let ms = 0; ms < hours * 3600000; ms += step) g.tick(step);
  const soak = g.soak(), log = g.turns.all(), saved = g.scores;
  assert.deepEqual([...soak.faultLog], []);
  assert.equal(soak.faults, 0);
  assert.equal(soak.errors, 0);
  assert.ok(soak.flights >= hours * 40, 'the station stays busy: ' + soak.flights + ' flights');
  for (const [what, count] of Object.entries({ walkaways: soak.walkaways, abandons: soak.abandons, doubleClicks: soak.doubleClicks, idleResets: soak.idleResets })) {
    assert.ok(count > 0, 'the day includes ' + what);
  }
  assert.equal(saved.length, soak.saved + soak.abandons, 'every played flight is on the board once, named or as ???');
  assert.ok(soak.flights - log.length >= 0 && soak.flights - log.length <= 1, 'every started turn is logged; at most one is still open: ' + soak.flights + ' flights, ' + log.length + ' turns in the log');
  const report = g.turns.report('2026-12-14', NOON + g.now());
  assert.equal(report.started, log.length);
  assert.ok(saved.length - report.played >= 0 && saved.length - report.played <= 1, 'a saved score is a played turn');
  assert.equal(report.untouched, soak.walkaways);
  assert.ok(saved.every(score => rules.isPace(score.pace) && score.sky === TODAY && score.rules === rules.RULESET));
  const climb = rules.climbOf(saved);
  assert.equal(climb.total, saved.reduce((sum, score) => sum + score.score, 0));
  assert.ok(climb.layer >= 1 && climb.breakers.length === climb.layer);
  t.diagnostic('booth day on a stepped clock: ' + hours + ' h, ' + soak.flights + ' flights, ' + saved.length + ' scores, ' + soak.walkaways + ' walk-aways, '
    + soak.abandons + ' abandoned initials, ' + soak.doubleClicks + ' double-clicks, ' + soak.idleResets + ' idle resets, ' + soak.faults + ' faults, median turn '
    + Math.round(report.medianReady / 1000) + ' s, climb ' + climb.total + ' (' + climb.name + ')');
});
