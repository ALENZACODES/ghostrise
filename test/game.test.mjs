import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as rules from '../js/rules.js';
import { qrMatrix } from '../js/qr.js';
import { Turns } from '../js/turns.js';
import { HOME } from '../js/build.js';

// Execute the actual game loop and event handlers. Only browser drawing, sound and storage are
// replaced here; these checks do not test rendering or replace the real-browser booth checks.
// The rules, the turn log and the take-home code are the real modules.
const source = readFileSync(new URL('../js/game.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '');
const TODAY = '2026-12-14';
const NOON = new Date(2026, 11, 14, 12).getTime(); // the stepped clock starts at midday on that day
let games = 0;

function game({ search = '?booth', seed = 19, board = [] } = {}) {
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
  const store = {
    ns: '', persistent: true,
    all: () => scores,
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
  turns.ns = '.game' + (++games);
  const sfx = new Proxy({ muted: true }, {
    get: (target, key) => key in target ? target[key] : () => { sounds.push(key); }
  });
  const art = new Proxy({
    C: new Proxy({}, { get: () => '#ffffff' }),
    fit: (_ctx, _text, size) => size,
    text: (_ctx, text) => drawn.push(String(text)),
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
  function key(key) { emit(windowEvents, 'keydown', { key }); }
  function save(name = 'SKY') {
    for (const letter of name) key(letter);
    press('SAVE SCORE');
    assert.equal(k.state, 'results');
  }
  return {
    k, scores, sounds, messages, drawn, turns, tick, pointer, press, hit, start, finishByIdle, flyOut, key, save,
    now: () => now,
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

