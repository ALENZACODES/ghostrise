// Offline leaderboard. Run from the repo root with:  node --test
// localStorage is replaced by a small in-memory stand-in that counts how often it is read.
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
let reads = 0;
globalThis.localStorage = {
  getItem: k => { reads++; return mem.has(k) ? mem.get(k) : null; },
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: k => { mem.delete(k); }
};
const { Store, Relay, today } = await import('../js/store.js');

const run = (name, score, more = {}) => ({ name, score, acc: 90, rt: 400, bestRt: 300, combo: 12, storms: 0, hits: 80, shots: 88, ...more });
const fresh = ns => { Store.ns = ns; Store.invalidate(); };

test('a saved score gets today\'s date, a time, an id the relay accepts, and cleaned initials', () => {
  fresh('.t1');
  const e = Store.add(run('jh', 1200));
  assert.equal(e.day, today());
  assert.match(e.id, /^[a-z0-9]{4,24}$/);
  assert.equal(e.name, 'JH');
  assert.equal(Store.add(run('ASS', 5)).name, '???');
  assert.equal(JSON.parse(mem.get('skyflick.v1.scores.t1')).length, 2);
});

test('higher score ranks first; on a tie the earlier flight stays ahead', () => {
  fresh('.t2');
  const a = Store.add(run('AAA', 500)), b = Store.add(run('BBB', 900)), c = Store.add(run('CCC', 900));
  c.ts = b.ts + 5; Store._save([...Store.all()]);
  assert.deepEqual(Store.top().map(e => e.name), ['BBB', 'CCC', 'AAA']);
  assert.equal(Store.rankOf(a), 3);
  assert.equal(Store.rankOf(b), 1);
  assert.equal(Store.countDay(), 3);
});

test('the live row: where a score would rank right now', () => {
  fresh('.t3');
  [1000, 3000, 2000].forEach((s, i) => Store.add(run('P' + i, s)));
  assert.equal(Store.rankFor(0), 4);
  assert.equal(Store.rankFor(1500), 3);
  assert.equal(Store.rankFor(2000), 3); // a tie goes to the flight that is already on the board
  assert.equal(Store.rankFor(3001), 1);
});

test('reading the board every frame does not re-read storage', () => {
  fresh('.t4');
  for (let i = 0; i < 50; i++) Store.add(run('P' + (i % 10), i * 100));
  Store.top(); // first read after the last write
  const before = reads;
  for (let i = 0; i < 600; i++) { Store.top(today(), 3); Store.top(today(), 10); Store.rankOf(Store.all()[7]); Store.countDay(); }
  assert.equal(reads, before);
});

test('a change made by another window is picked up after invalidate()', () => {
  fresh('.t5');
  Store.add(run('ONE', 100));
  assert.equal(Store.top().length, 1);
  const other = JSON.parse(mem.get('skyflick.v1.scores.t5'));
  other.push({ ...other[0], id: 'zzzz1', name: 'TWO', score: 900 });
  mem.set('skyflick.v1.scores.t5', JSON.stringify(other)); // what a second window would have written
  assert.equal(Store.top().length, 1); // cached
  Store.invalidate();                   // what the BroadcastChannel / storage listeners do
  assert.deepEqual(Store.top().map(e => e.name), ['TWO', 'ONE']);
});

test('a write never overwrites a score another window saved a moment earlier', () => {
  fresh('.t6');
  Store.add(run('ONE', 100));
  Store.top();
  const other = JSON.parse(mem.get('skyflick.v1.scores.t6'));
  other.push({ ...other[0], id: 'zzzz2', name: 'TWO', score: 900 });
  mem.set('skyflick.v1.scores.t6', JSON.stringify(other));
  Store.add(run('TRI', 500)); // no invalidate() in between
  assert.deepEqual(Store.top().map(e => e.name), ['TWO', 'TRI', 'ONE']);
});

test('merge adds only new, well-formed scores and cleans their initials', () => {
  fresh('.t7');
  const mine = Store.add(run('ME', 700));
  const day = today(), ts = Date.now();
  const added = Store.merge([
    { ...mine },                                                         // already here
    { id: 'relay1', day, ts, name: 'ass', score: 800, acc: 1, rt: 1, bestRt: 1, combo: 1 },
    { id: 'relay2', day, ts, name: 'OK', score: 100, acc: 1, rt: 1, bestRt: 1, combo: 1 },
    { id: 'relay2', day, ts, name: 'DUP', score: 100 },                 // same id twice in one batch
    { day, ts, name: 'NOID', score: 5 }, null, 'junk', { id: 'x', day, ts, name: 'NAN', score: 'lots' }
  ]);
  assert.equal(added, 2);
  assert.deepEqual(Store.top().map(e => e.name), ['???', 'ME', 'OK']);
});

test('sync with the relay: a score staff removed there disappears here, recent and waiting ones stay', () => {
  fresh('.t8');
  const day = today(), old = Date.now() - 60000;
  const mk = (id, name, score, ts = old) => ({ id, day, ts, name, score, acc: 1, rt: 1, bestRt: 1, combo: 1 });
  Store._save([mk('keep1', 'AAA', 100), mk('gone1', 'BAD', 999), mk('wait1', 'QUE', 50), mk('new01', 'NEW', 60, Date.now())]);
  Store.sync(day, [mk('keep1', 'AAA', 100), mk('far01', 'FAR', 300)], true, new Set(['wait1']));
  assert.deepEqual(Store.top().map(e => e.name), ['FAR', 'AAA', 'NEW', 'QUE']);
  // when the relay only sent part of the day, nothing is removed
  Store.sync(day, [mk('far01', 'FAR', 300)], false);
  assert.equal(Store.countDay(), 4);
});

test('sync with the relay: an empty answer wipes nothing unless staff cleared the day', () => {
  fresh('.t8b');
  const day = today(), old = Date.now() - 60000;
  const mk = (id, name, score, ts = old) => ({ id, day, ts, name, score, acc: 1, rt: 1, bestRt: 1, combo: 1 });
  Store._save([mk('a0001', 'AAA', 100), mk('b0001', 'BBB', 200), mk('late1', 'NEW', 50, Date.now())]);
  Store.sync(day, [], true); // a relay started on the wrong, empty scores file
  assert.equal(Store.countDay(), 3);
  Store.sync(day, [], true, new Set(), Date.now(), Date.now() - 30000); // staff cleared the day 30 seconds ago
  assert.deepEqual(Store.top().map(e => e.name), ['NEW']);
});

test('staff: remove takes one score off, clearDay takes today off and leaves other days', () => {
  fresh('.t9');
  const a = Store.add(run('AAA', 100)); Store.add(run('BBB', 200));
  Store._save([...Store.all(), { ...a, id: 'old001', day: '2020-01-01', name: 'OLD' }]);
  assert.equal(Store.remove(a.id), true);
  assert.equal(Store.remove(a.id), false);
  assert.deepEqual(Store.top().map(e => e.name), ['BBB']);
  Store.clearDay();
  assert.equal(Store.countDay(), 0);
  assert.equal(Store.all().length, 1);
});

test('day stats: flights, best score, fastest flick, average accuracy', () => {
  fresh('.t10');
  assert.deepEqual(Store.dayStats(), { runs: 0, bestRt: 0, avgAcc: 0, best: 0 });
  Store.add(run('AAA', 100, { acc: 80, bestRt: 310 })); Store.add(run('BBB', 900, { acc: 91, bestRt: 0 })); Store.add(run('CCC', 300, { acc: 99, bestRt: 250 }));
  assert.deepEqual(Store.dayStats(), { runs: 3, best: 900, bestRt: 250, avgAcc: 90 });
});

test('CSV: today by default, every stored day on request', () => {
  fresh('.t11');
  const a = Store.add(run('AAA', 100, { storms: 2 }));
  Store._save([...Store.all(), { ...a, id: 'old002', day: '2020-01-01', name: 'OLD' }]);
  const rows = Store.csv().split('\r\n');
  assert.equal(rows[0], 'day,time,name,score,accuracy,flick_ms,fastest_flick_ms,max_combo,storms_hit');
  assert.equal(rows.length, 2);
  assert.ok(rows[1].startsWith(today() + ',') && rows[1].endsWith(',AAA,100,90,400,300,12,2'));
  assert.equal(Store.csv(null).split('\r\n').length, 3);
});

test('the board never grows past 2,000 scores; the oldest go first', () => {
  fresh('.t12');
  const day = today(), list = [];
  for (let i = 0; i < 2005; i++) list.push({ id: 'cap' + i, day, ts: 1000 + i, name: 'CAP', score: i, acc: 1, rt: 1, bestRt: 1, combo: 1 });
  Store._save(list);
  assert.equal(Store.all().length, 2000);
  assert.ok(Store.all().every(e => e.ts >= 1005));
});

test('damaged storage starts an empty board instead of throwing', () => {
  fresh('.t13');
  mem.set('skyflick.v1.scores.t13', '{not json');
  assert.deepEqual(Store.all(), []);
  mem.set('skyflick.v1.scores.t13', '{"not":"a list"}'); Store.invalidate();
  assert.deepEqual(Store.all(), []);
});

test('without a relay nothing is queued for upload', () => {
  fresh('.t14');
  Store.add(run('AAA', 100));
  assert.equal(Relay.expected, false);
  assert.equal(Relay.queued, 0);
  assert.equal(mem.has('skyflick.v1.scores.t14.pending'), false);
});
