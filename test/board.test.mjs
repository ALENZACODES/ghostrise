import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { ANON, cleanSky, RULESET, climbOf, returning } from '../js/rules.js';
import { Store, today as calendarDay } from '../js/store.js';
import { Turns, dayReport } from '../js/turns.js';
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
      add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name),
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
  const elements = new Map(), timers = new Map(), confirmations = [], windowEvents = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const relay = { expected: false, detect: async () => false, queued: 0, lastError: '' };
  const turns = Object.create(Turns); // the real turn log, in a namespace of its own for this board
  turns.ns = '.board' + boards;
  const sandbox = {
    Store, Relay: relay, ANON, cleanSky, RULESET, climbOf, returning, dayReport, BUILD, HOME,
    Turns: turns,
    today: () => day, onChange: fn => { listener = fn; },
    qrMatrix: link => { encoded = link; return [[true]]; },
    location: { search: (sky ? '?sky=' + sky : '?') + (staff ? '&staff' : '') },
    document: { getElementById: get, createElement: element, body: element() },
    navigator: {}, window: { isSecureContext: false }, URLSearchParams,
    setTimeout: fn => { timers.set(++timer, fn); return timer; },
    clearTimeout: id => timers.delete(id), setInterval: () => 0,
    addEventListener: (type, fn) => windowEvents.set(type, fn),
    confirm: message => { confirmations.push(message); return false; }
  };
  vm.runInNewContext(source + '\nglobalThis.boardTest = { render, onLive, models, resetDay, turnLog, reportText };', sandbox, { filename: 'js/board.js' });
  return {
    ...sandbox.boardTest, get, relay, confirmations, turns,
    key: fields => windowEvents.get('keydown')(fields),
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

test('Shift+R asks to clear the day on the staff screen only, never on the public board', () => {
  const here = { sky: 'ALPHA', rules: RULESET };
  const open = board({ scores: [entry('same01')] });
  open.key({ key: 'R', shiftKey: true });
  assert.equal(open.confirmations.length, 0, 'a keyboard left by the second screen cannot reach the reset');
  assert.equal(Store.countDay(calendarDay(), here), 1);

  const staff = board({ staff: true, scores: [entry('same01')] });
  staff.key({ key: 'r', shiftKey: false });
  staff.key({ key: 'R', shiftKey: false });
  assert.equal(staff.confirmations.length, 0, 'R alone is not the shortcut');
  staff.key({ key: 'R', shiftKey: true });
  assert.equal(staff.confirmations.length, 1);
  assert.match(staff.confirmations[0], /ALL skies and rules versions for today/);
  assert.equal(Store.countDay(calendarDay(), here), 1, 'declining the question changes nothing');
});

test('the default sky and relay query roll over together', () => {
  const b = board({ sky: '' });
  b.setDay('2099-01-02');
  b.render();
  assert.equal(b.link().searchParams.get('sky'), '2099-01-02');
  assert.equal(b.relay.context().sky, '2099-01-02');
});

// ----- the climb -----
test('the climb card adds up this sky and rules only, and names the pilot who reached the last layer', () => {
  const b = board({ scores: [
    entry('same01', { score: 30000, ts: Date.now() - 9000, name: 'MIA' }),
    entry('same02', { score: 25000, ts: Date.now() - 8000, name: 'KAI' }),
    entry('beta01', { sky: 'BETA', score: 900000 }),
    entry('old001', { rules: 'sky-v1', score: 900000 }),
    entry('legacy', { sky: undefined, rules: undefined, score: 900000 })
  ] });
  assert.equal(b.get('alt').textContent, '55,000');
  assert.equal(b.get('altfrom').textContent, 'CLOUD DECK 50,000');
  assert.equal(b.get('altnext').textContent, 'THUNDERHEADS 100,000');
  assert.equal(b.get('altbar').style.width, '10%');
  assert.equal(b.get('altlive').style.width, '0%');
  assert.match(b.get('altnote').textContent, /^CLOUD DECK reached at \d\d:\d\d by KAI\.$/);
  assert.equal(b.get('climb').classList.contains('up'), false, 'a board that opens above a layer does not announce it again');
});

test('an empty sky starts on the runway, and a layer reached by ??? is credited to an unnamed pilot', () => {
  const empty = board();
  assert.equal(empty.get('alt').textContent, '0');
  assert.equal(empty.get('altfrom').textContent, 'RUNWAY 0');
  assert.equal(empty.get('altnext').textContent, 'CLOUD DECK 50,000');
  assert.equal(empty.get('altbar').style.width, '0%');
  assert.equal(empty.get('altnote').textContent, 'Every point from every pilot lifts the booth.');
  const b = board({ scores: [entry('same01', { score: 60000, name: '???' })] });
  assert.match(b.get('altnote').textContent, /^CLOUD DECK reached at \d\d:\d\d by an unnamed pilot\.$/);
});

test('a flight in the air shows on the climb before it is saved, and a cancelled one leaves nothing', () => {
  const b = board({ scores: [entry('same01', { score: 40000 })] });
  b.live({ score: 4000 });
  assert.equal(b.get('altlive').style.width, '8%');
  assert.equal(b.get('altnote').textContent, '+4,000 in flight. 6,000 to CLOUD DECK.');
  assert.equal(b.get('climb').classList.contains('lifting'), true);
  b.live({ score: 12000 });
  assert.equal(b.get('altlive').style.width, '20%', 'the segment stops at the layer');
  assert.equal(b.get('altnote').textContent, 'This flight is on course for CLOUD DECK.');
  assert.equal(b.get('alt').textContent, '40,000', 'an unsaved flight is not banked');
  b.live({ end: true, score: 12300 });
  assert.equal(b.get('altnote').textContent, 'This flight is on course for CLOUD DECK.', 'landed and entering initials: still pending');
  b.live({ off: true });
  assert.equal(b.get('altlive').style.width, '0%');
  assert.equal(b.get('altnote').textContent, 'Every point from every pilot lifts the booth.');
  assert.equal(b.get('climb').classList.contains('lifting'), false);
  b.live({ sky: 'BETA', score: 30000 });
  assert.equal(b.get('altlive').style.width, '0%', 'a flight on another sky lifts nothing here');
});

test('a saved flight that reaches a new layer pulses the climb card and moves the bar to the next layer', () => {
  const b = board({ scores: [entry('same01', { score: 49000 })] });
  b.live({ score: 2000 });
  const saved = entry('same02', { score: 2000, ts: Date.now(), name: 'JET' });
  Store.merge([saved], false);
  b.message({ type: 'score', entry: saved });
  assert.equal(b.get('alt').textContent, '51,000');
  assert.equal(b.get('altfrom').textContent, 'CLOUD DECK 50,000');
  assert.equal(b.get('altnext').textContent, 'THUNDERHEADS 100,000');
  assert.equal(b.get('altbar').style.width, '2%');
  assert.equal(b.get('altlive').style.width, '0%');
  assert.equal(b.get('climb').classList.contains('up'), true);
  assert.match(b.get('altnote').textContent, /^CLOUD DECK reached at \d\d:\d\d by JET\.$/);
  Store.remove(saved.id, false);
  b.render();
  assert.equal(b.get('alt').textContent, '49,000', 'a score staff remove takes its lift with it');
  assert.equal(b.get('altnote').textContent, 'Every point from every pilot lifts the booth.');
});

test('at the shared score cap the live climb is a preview, even when other skies fill the space', () => {
  const b = board({ scores: [entry('same01', { score: 49000 }),
    ...Array.from({ length: Store.cap - 1 }, (_, i) => entry('beta' + i.toString(36).padStart(4, '0'),
      { sky: 'BETA', score: 1, ts: Date.now() - 10000 - i }))
  ] });
  b.live({ score: 2000 });
  assert.equal(b.get('alt').textContent, '49,000');
  assert.equal(b.get('altlive').style.width, '2%', 'the unbanked segment still shows its preview');
  assert.equal(b.get('altnote').textContent, 'At score limit: lift is a preview until saved.');
  assert.doesNotMatch(b.get('altnote').textContent, /on course for CLOUD DECK/);
  Store.remove('beta0000', false);
  b.render();
  assert.equal(b.get('altnote').textContent, 'This flight is on course for CLOUD DECK.', 'there is now room to retain the next save');
});

// ----- staff: the day in numbers -----
test('the staff screen shows six turn numbers and writes the day report for its own sky', () => {
  const b = board({ staff: true, scores: [
    entry('same01', { score: 30000, name: 'JET', rt: 480, ts: Date.now() - 9000 }),
    entry('same02', { score: 31000, name: 'JET', rt: 450, ts: Date.now() - 8000 }),
    entry('beta01', { sky: 'BETA', score: 900000 })
  ] });
  const noon = new Date();
  noon.setHours(12, 0, 0, 0);
  b.turns.add({ at: noon.getTime(), out: 'saved', result: 55000, ready: 60000, score: 30000, again: true, repeat: false });
  b.turns.add({ at: noon.getTime() + 70000, out: 'saved', result: 55000, ready: 60000, score: 31000, again: false, repeat: true });
  b.turns.add({ at: noon.getTime() + 140000, out: 'untouched', result: 0, ready: 10400, score: 0, again: false, repeat: false });
  b.turnLog();
  assert.equal(b.get('tcount').textContent, '3');
  assert.equal(b.get('tmedian').textContent, '60 s');
  assert.equal(b.get('trate').textContent, '60');
  assert.equal(b.get('tagain').textContent, '1');
  assert.equal(b.get('tfree').textContent, '1');
  assert.match(b.get('thour').textContent, /^\d$/);
  const text = b.reportText();
  assert.ok(text.includes('sky ALPHA, rules ' + RULESET + ', build ' + BUILD + '.'));
  assert.ok(text.includes('Logged turns: 3'));
  assert.ok(text.includes('Pace estimate: 60 played turns per hour, assuming no gap between turns.'));
  assert.ok(text.includes('Scope: completed turns for this date across all skies and rules versions in this browser profile.'));
  assert.ok(text.includes('Scope: this date, sky ALPHA and rules ' + RULESET + '.'));
  assert.ok(text.includes('Turn retention limit: ' + b.turns.cap.toLocaleString('en-US') + ' records'));
  assert.ok(text.includes('Board retention limit: ' + Store.cap.toLocaleString('en-US') + ' records'));
  assert.ok(text.includes('Flights on the board: 2'));
  assert.ok(text.includes('Initials with more than one flight: 1 (2 flights)'));
  assert.ok(text.includes('Median change in flick time, first flight to latest: -30 ms'));
  assert.ok(text.includes('Altitude: 61,000'));
  assert.equal(text.includes('900,000'), false, 'another sky stays out of this report');
  assert.equal(b.get('home').hidden, true);
});

test('an empty staff screen shows dashes and zeros instead of broken numbers', () => {
  const b = board({ staff: true });
  b.turnLog();
  assert.equal(b.get('tcount').textContent, '0');
  assert.equal(b.get('tmedian').textContent, '-');
  assert.equal(b.get('trate').textContent, '-');
  assert.equal(b.get('tfree').textContent, '0');
  assert.match(b.reportText(), /Median played turn: no completed played turns yet/);
});

test('a named-sky report separates all-station turns from the selected retained score group', () => {
  const b = board({ staff: true, sky: 'FINAL', scores: [
    entry('final1', { sky: 'FINAL', score: 1000, name: '???' }),
    entry('other1', { sky: 'QUALIFY', score: 2000, name: 'JET' }),
    entry('older1', { sky: 'FINAL', rules: 'sky-v1', score: 3000, name: 'JET' })
  ] });
  const at = Date.now();
  // Course fields do not live in a turn record. Every closed turn in the profile is counted.
  b.turns.add({ at, out: 'saved', result: 50000, ready: 60000, score: 1000, sky: 'FINAL', rules: RULESET });
  b.turns.add({ at: at + 1, out: 'saved', result: 50000, ready: 60000, score: 2000, sky: 'QUALIFY', rules: RULESET });
  b.turns.add({ at: at + 2, out: 'unnamed', result: 78000, ready: 78000, score: 3000, sky: 'FINAL', rules: 'sky-v1' });
  const text = b.reportText();
  assert.match(text, /Logged turns: 3/);
  assert.match(text, /confirmed 2, saved after idle 1/);
  assert.match(text, /across all skies and rules versions in this browser profile/);
  assert.match(text, /Active turns and results awaiting handoff are absent/);
  assert.match(text, /Flights on the board: 1/);
  assert.match(text, /Best score: 1,000\. Median score: 1,000\./);
  assert.match(text, /Altitude: 1,000/);
  assert.match(text, /Scores can include other stations synchronized through the relay/);
  assert.equal(text.includes('Best score: 3,000'), false);
});

test('staff warns about an unreadable turn log and clears the warning when reads recover', () => {
  const b = board({ staff: true });
  b.turns.add({ at: Date.now(), out: 'saved', result: 50000, ready: 60000, score: 1000 });
  const getItem = localStorage.getItem;
  try {
    localStorage.getItem = key => {
      if (key === b.turns.key()) throw new Error('storage blocked');
      return getItem(key);
    };
    b.turnLog();
    assert.equal(b.get('tcount').textContent, '1', 'the cached log stays visible with its warning');
    assert.match(b.get('foot').textContent, /Turn storage unavailable in this window: report may be incomplete/);
    assert.match(b.reportText(), /Turn storage warning: this window could not read or save the turn log/);
  } finally { localStorage.getItem = getItem; }
  b.turnLog();
  assert.doesNotMatch(b.get('foot').textContent, /Turn storage unavailable/);
  assert.doesNotMatch(b.reportText(), /Turn storage warning/);
});
