// Booth turn log. Run from the repo root with:  node --test
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: k => { mem.delete(k); }
};
const { Turns, OUTCOMES, dayReport } = await import('../js/turns.js');
const { Store, today } = await import('../js/store.js');
const { climbOf, returning } = await import('../js/rules.js');

const fresh = ns => { Turns.ns = ns; Turns.clear(); };
const turn = (out, more = {}) => ({ at: Date.now(), out, result: 0, ready: 9000, score: 0, again: false, repeat: false, ...more });
const stored = ns => JSON.parse(mem.get('skyflick.v1.turns' + ns));

test('a logged turn is a flat record with its day, and it is on disk as soon as add() returns', () => {
  fresh('.t1');
  const saved = Turns.add(turn('saved', { result: 58400.4, ready: 63100.6, score: 21400, again: true }));
  assert.deepEqual(Object.keys(saved).sort(), ['again', 'at', 'day', 'out', 'ready', 'repeat', 'result', 'score']);
  assert.equal(saved.day, today());
  assert.equal(saved.result, 58400);
  assert.equal(saved.ready, 63101);
  assert.deepEqual(stored('.t1'), [saved]);
});

test('the log holds no initials', () => {
  fresh('.t2');
  Turns.add({ ...turn('saved', { result: 50000, ready: 60000, score: 900 }), name: 'SKY', initials: 'SKY' });
  assert.equal(/SKY|name|initial/i.test(mem.get('skyflick.v1.turns.t2')), false);
});

test('unknown outcomes and broken numbers are refused', () => {
  fresh('.t3');
  assert.equal(Turns.add(turn('exploded')), null);
  assert.equal(Turns.add(turn('saved', { at: 'yesterday' })), null);
  assert.equal(Turns.add(turn('saved', { at: -5 })), null);
  assert.equal(Turns.all().length, 0);
  assert.equal(Turns.add(turn('hidden', { ready: -40, result: NaN })).ready, 0, 'a negative time is stored as zero');
  assert.deepEqual(OUTCOMES, ['saved', 'unnamed', 'untouched', 'no-hits', 'hidden', 'resized']);
});

test('summary: counts by outcome, median turn and result times, replays and the last hour', () => {
  fresh('.t4');
  const noon = new Date();
  noon.setHours(12, 0, 0, 0); // fixed to midday so every turn below falls on today
  const now = noon.getTime();
  Turns.add(turn('saved', { at: now - 50 * 60000, result: 56000, ready: 61000, score: 9000 }));
  Turns.add(turn('saved', { at: now - 40 * 60000, result: 60000, ready: 70000, score: 12000, again: true, repeat: true }));
  Turns.add(turn('unnamed', { at: now - 30 * 60000, result: 80000, ready: 81000, score: 4000 }));
  Turns.add(turn('untouched', { at: now - 20 * 60000, ready: 10400 }));
  Turns.add(turn('no-hits', { at: now - 10 * 60000, ready: 13000 }));
  Turns.add(turn('hidden', { at: now - 5 * 60000, ready: 7000 }));
  assert.deepEqual(Turns.summary(today(), now), {
    started: 6, saved: 2, unnamed: 1, untouched: 1, noHits: 1, hidden: 1, resized: 0, played: 3,
    medianReady: 70000, medianResult: 60000, again: 1, repeat: 1, lastHour: 6
  });
  assert.equal(Turns.summary(today(), now + 35 * 60000).lastHour, 3, 'turns older than an hour drop out of the last hour');
});

test('summary: an empty day is all zeros, and another day is not counted', () => {
  fresh('.t5');
  const empty = Turns.summary();
  assert.equal(empty.started, 0);
  assert.equal(empty.medianReady, 0);
  Turns.add(turn('saved', { at: new Date(2020, 0, 1, 12).getTime(), result: 50000, ready: 60000, score: 5 }));
  assert.equal(Turns.all().length, 1);
  assert.equal(Turns.summary().started, 0);
  assert.equal(Turns.summary('2020-01-01').started, 1);
});

test('a resized flight is recorded as an interruption and is excluded from played-turn medians', () => {
  fresh('.resized');
  Turns.add(turn('saved', { result: 50000, ready: 60000, score: 1000 }));
  Turns.add(turn('resized', { ready: 7000, score: 0 }));
  const summary = Turns.summary();
  assert.equal(summary.started, 2);
  assert.equal(summary.resized, 1);
  assert.equal(summary.played, 1);
  assert.equal(summary.medianReady, 60000);
  assert.match(Turns.csv(), /,resized,,7\.0,0,0,0/);
});

test('summary is recomputed when a turn is added, even inside its two-second reuse window', () => {
  fresh('.t6');
  const now = Date.now();
  Turns.add(turn('untouched', { at: now }));
  assert.equal(Turns.summary(today(), now).started, 1);
  Turns.add(turn('untouched', { at: now }));
  assert.equal(Turns.summary(today(), now).started, 2);
});

test('CSV: one header, one row for each turn of the day, seconds with one decimal', () => {
  fresh('.t7');
  Turns.add(turn('saved', { result: 58400, ready: 63149, score: 21400, again: true }));
  Turns.add(turn('untouched', { ready: 10420 }));
  Turns.add(turn('saved', { at: new Date(2020, 0, 1, 12).getTime(), result: 50000, ready: 60000, score: 5 }));
  const rows = Turns.csv().split('\r\n');
  assert.equal(rows[0], 'day,start_time,outcome,seconds_to_result,seconds_to_ready,score,next_turn_from_results,same_initials_as_previous');
  assert.equal(rows.length, 3);
  assert.ok(rows[1].startsWith(today() + ',') && rows[1].endsWith(',saved,58.4,63.1,21400,1,0'), rows[1]);
  assert.ok(rows[2].endsWith(',untouched,,10.4,0,0,0'), rows[2]);
  assert.equal(Turns.csv(null).split('\r\n').length, 4);
});

test('the log stops growing at its cap and keeps the newest turns', () => {
  fresh('.t8');
  const base = Date.now() - 10000000;
  const list = [];
  for (let i = 0; i < Turns.cap + 3; i++) list.push({ at: base + i, day: today(), out: 'untouched', result: 0, ready: 1, score: 0, again: false, repeat: false });
  mem.set('skyflick.v1.turns.t8', JSON.stringify(list.slice(0, Turns.cap)));
  Turns.all(true);
  for (const t of list.slice(Turns.cap)) Turns.add(t);
  assert.equal(Turns.all().length, Turns.cap);
  assert.equal(Turns.all()[0].at, base + 3);
  assert.equal(stored('.t8').length, Turns.cap);
});

test('blocked storage: turns stay in this tab, are reported as unsaved, and are written on recovery', () => {
  fresh('.t9');
  const setItem = localStorage.setItem;
  try {
    localStorage.setItem = () => { throw new Error('quota'); };
    Turns.add(turn('untouched'));
    Turns.add(turn('untouched'));
    assert.equal(Turns.persistent, false);
    assert.equal(Turns.all().length, 2);
    assert.equal(Turns.all(true).length, 2, 'an older disk copy must not replace unsaved turns');
    assert.equal(Turns.summary().started, 2);
  } finally { localStorage.setItem = setItem; }
  Turns.add(turn('untouched'));
  assert.equal(Turns.persistent, true);
  assert.equal(stored('.t9').length, 3);
});

test('a staff screen in another window sees turns after a fresh read; damaged storage reads as empty', () => {
  fresh('.t10');
  assert.equal(Turns.all().length, 0);
  const other = [{ at: Date.now(), day: today(), out: 'saved', result: 50000, ready: 60000, score: 700, again: false, repeat: false }, { broken: true }, null];
  mem.set('skyflick.v1.turns.t10', JSON.stringify(other)); // what the play window wrote
  assert.equal(Turns.all().length, 0, 'cached until asked');
  assert.equal(Turns.all(true).length, 1);
  assert.equal(Turns.summary(today(), Date.now(), true).saved, 1);
  mem.set('skyflick.v1.turns.t10', '{not json');
  assert.doesNotThrow(() => Turns.all(true));
  mem.set('skyflick.v1.turns.t10', '{"not":"a list"}');
  assert.deepEqual(Turns.all(true), []);
});

// ----- day report -----
// Six turns spread over two clock hours of today, the same day for every test below.
function reportedDay(ns) {
  fresh(ns);
  const at = (hour, minute) => { const d = new Date(); d.setHours(hour, minute, 0, 0); return d.getTime(); };
  Turns.add(turn('saved', { at: at(10, 5), result: 56000, ready: 61000, score: 9000 }));
  Turns.add(turn('saved', { at: at(10, 20), result: 60000, ready: 72000, score: 12000, again: true, repeat: true }));
  Turns.add(turn('unnamed', { at: at(10, 40), result: 80000, ready: 81000, score: 4000 }));
  Turns.add(turn('untouched', { at: at(11, 2), ready: 10400 }));
  Turns.add(turn('no-hits', { at: at(11, 10), ready: 13000 }));
  Turns.add(turn('resized', { at: at(11, 30), ready: 7000 }));
  return at(11, 45);
}

test('report: the summary plus released turns, turns an hour at the median, and the day by the clock', () => {
  const now = reportedDay('.r1');
  const r = Turns.report(today(), now);
  assert.equal(r.started, 6);
  assert.equal(r.played, 3);
  assert.equal(r.released, 3, 'untouched, no-hits and resized turns left without a score');
  assert.equal(r.medianReady, 72000);
  assert.equal(r.perHour, 50, '3,600 seconds at a 72-second median turn');
  assert.deepEqual(r.byHour, [{ hour: 10, count: 3 }, { hour: 11, count: 3 }]);
  assert.deepEqual(r.peak, { hour: 10, count: 3 }, 'the earlier of two equal hours');
  assert.equal(r.lastHour, 3);
  assert.equal(Turns.report('2020-01-01').started, 0);
});

test('report: an empty day has no rate, no hours and no peak', () => {
  fresh('.r2');
  const r = Turns.report();
  assert.equal(r.perHour, 0);
  assert.equal(r.released, 0);
  assert.deepEqual(r.byHour, []);
  assert.equal(r.peak, null);
});

test('day report: plain text with the turns, the scores, returning initials and the climb', () => {
  const now = reportedDay('.r3');
  const flights = [
    { id: 'a', name: 'JET', score: 30000, ts: now - 5000, rt: 480 },
    { id: 'b', name: '???', score: 25000, ts: now - 4000, rt: 0 },
    { id: 'c', name: 'JET', score: 31500, ts: now - 3000, rt: 450 }
  ];
  const text = dayReport({
    day: today(), sky: 'FINALS', rules: 'sky-v2', build: 'test-build', now,
    turns: Turns.report(today(), now), flights, back: returning(flights), climb: climbOf(flights),
    turnCap: Turns.cap, scoreCap: Store.cap
  });
  const lines = text.split('\r\n');
  assert.equal(lines[0], 'GHOSTRISE day report');
  assert.equal(lines[1], 'Day ' + today() + ', sky FINALS, rules sky-v2, build test-build.');
  assert.match(lines[2], /^Written at 11:45 from one browser/);
  for (const line of [
    'Scope: completed turns for this date across all skies and rules versions in this browser profile.',
    'A turn is logged at handoff or return to the title. Active turns and results awaiting handoff are absent.',
    'Unsaved turns in another window are not available to this report.',
    'Turn retention limit: 4,000 records across all dates. Counts describe the retained log.',
    'Logged turns: 6',
    'Played to a result: 3 (confirmed 2, saved after idle 1)',
    'Released without a score: 3 (never touched 1, no cloud popped 1, window hidden 0, window resized 1)',
    'Median played turn, from the start action to a free station: 72 s',
    'Pace estimate: 50 played turns per hour, assuming no gap between turns.',
    'The estimate uses completed played turns only and excludes released turns and idle gaps.',
    'Median time to the result screen: 60 s',
    'Logged turns starting in the last 60 minutes: 3',
    'Busiest logged start hour: 10:00 with 3 turns',
    'Turns by start hour: 10:00 3, 11:00 3',
    'Next turn started straight from the results screen: 1',
    'Same initials as the save before: 1 (a hint of a replay, not proof)',
    'Scope: this date, sky FINALS and rules sky-v2. Scores can include other stations synchronized through the relay.',
    'Board retention limit: 2,000 records across all dates, skies and rules.',
    'Flights, comparisons and the climb use this retained subset. Removed or evicted scores are absent.',
    'Flights on the board: 3',
    'Best score: 31,500. Median score: 30,000.',
    'Initials with more than one flight: 1 (2 flights)',
    'Latest flight beat the first: 1 of 1',
    'Median change in score, first flight to latest: +1,500',
    'Median change in flick time, first flight to latest: -30 ms (1 with a timed flick both times)',
    'Initials are not identity: two people can share them.',
    'Compatible runs may come from different devices; these comparisons do not measure training gains.',
    'Altitude: 86,500',
    'Next layer: THUNDERHEADS at 100,000'
  ]) assert.ok(lines.includes(line), 'missing line: ' + line);
  assert.ok(lines.some(line => /^Layers reached: 1 \(CLOUD DECK \d\d:\d\d \?\?\?\)$/.test(line)), 'the layer, its time and the initials that reached it');
  assert.equal(lines.at(-1), 'These counts describe the retained records available to this browser.');
  assert.doesNotMatch(text, /Turn storage warning/);
  assert.equal(/\u2014/.test(text), false);
});

test('day report: an empty day still reads cleanly', () => {
  fresh('.r4');
  const text = dayReport({ day: today(), sky: today(), rules: 'sky-v2', build: 'b', turns: Turns.report(), flights: [], back: returning([]), climb: climbOf([]) });
  assert.match(text, /Logged turns: 0/);
  assert.match(text, /Median played turn: no completed played turns yet/);
  assert.match(text, /Flights on the board: 0/);
  assert.match(text, /Initials with more than one flight: 0\r\n/);
  assert.match(text, /Altitude: 0\r\nLayers reached: 0\r\nNext layer: CLOUD DECK at 50,000/);
  assert.equal(/NaN|undefined|null|Infinity/.test(text), false);
});

test('day report labels confirmed and idle saves without guessing who entered initials', () => {
  fresh('.r5');
  Turns.add(turn('saved', { result: 51000, ready: 60000, score: 700 }));
  Turns.add(turn('unnamed', { result: 78000, ready: 78000, score: 500 }));
  const text = dayReport({ day: today(), sky: 'TRIAL', rules: 'sky-v2', build: 'b', turns: Turns.report() });
  assert.match(text, /Played to a result: 2 \(confirmed 1, saved after idle 1\)/);
  assert.match(text, /Confirmed saves can have blank or filtered initials\./);
  assert.doesNotMatch(text, /saved with initials|left unnamed/);
  assert.equal(Turns.all().some(t => 'name' in t || 'initials' in t), false);
});

test('day report uses the supplied caps and warns when its turn log is only in memory', () => {
  fresh('.r6');
  const setItem = localStorage.setItem;
  try {
    localStorage.setItem = () => { throw new Error('quota'); };
    Turns.add(turn('saved', { result: 50000, ready: 60000, score: 700 }));
  } finally { localStorage.setItem = setItem; }
  const turns = Turns.report(today(), Date.now(), true);
  const text = dayReport({ day: today(), sky: 'TRIAL', rules: 'sky-v2', build: 'b', turns,
    turnCap: 17, scoreCap: 23, turnsPersistent: Turns.persistent });
  assert.match(text, /Logged turns: 1/);
  assert.match(text, /Turn retention limit: 17 records/);
  assert.match(text, /Board retention limit: 23 records/);
  assert.match(text, /Turn storage warning: this window could not read or save the turn log/);
  assert.match(text, /These counts may be stale or incomplete/);
  assert.match(text, /Unsaved turns in another window are not available/);
  assert.equal(Turns.persistent, false);
});
