// Booth turn log. Run from the repo root with:  node --test
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: k => { mem.delete(k); }
};
const { Turns, OUTCOMES } = await import('../js/turns.js');
const { today } = await import('../js/store.js');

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

