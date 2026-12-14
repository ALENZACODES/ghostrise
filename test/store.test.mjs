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
const { Store, Relay, today, onChange } = await import('../js/store.js');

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
  Store._save(Store.all().map(e => e.id === c.id ? { ...e, ts: b.ts + 5 } : e));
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
  assert.equal(rows[0], 'day,time,name,score,accuracy,flick_ms,fastest_flick_ms,max_combo,storms_hit,sky,rules');
  assert.equal(rows.length, 2);
  assert.ok(rows[1].startsWith(today() + ',') && rows[1].endsWith(',AAA,100,90,400,300,12,2,,'));
  assert.equal(Store.csv(null).split('\r\n').length, 3);
});

test('the board never grows past 2,000 scores; low older scores go first', () => {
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

const score = (id, value = 100, more = {}) => ({
  id, day: today(), ts: Date.now() - 60000, ...run('BOT', value), ...more
});
const response = (status, data) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json' }
});
const snapshot = (scores, more = {}) => ({
  scores, removed: [], clearedAt: 0, count: scores.length, complete: true, ...more
});

async function withRelay(ns, fn) {
  fresh(ns);
  const originalFetch = globalThis.fetch, timeout = Relay.timeoutMs, context = Relay.context;
  Relay.context = null;
  Relay.expected = true; Relay.on = false; Relay.needsKey = false; Relay.lastError = '';
  Relay.timeoutMs = 30; Relay._setPending([]);
  try { await fn(); }
  finally {
    globalThis.fetch = originalFetch;
    Relay.context = context;
    Relay.expected = false; Relay.on = false; Relay.timeoutMs = timeout;
  }
}

test('same score and timestamp use an id tie break shared with the relay', () => {
  fresh('.idtie');
  Store._save([score('sameb', 500, { ts: 1000 }), score('samea', 500, { ts: 1000 })]);
  assert.deepEqual(Store.top().map(e => e.id), ['samea', 'sameb']);
});

test('the display cap preserves the early leader and all of today\'s top ten', () => {
  fresh('.winner');
  const leaders = Array.from({ length: 10 }, (_, i) => score('winner' + i, 900000 - i, { ts: i }));
  const later = Array.from({ length: 2100 }, (_, i) => score('later' + i, 100 + i, { ts: 1000 + i }));
  Store._save(leaders.concat(later));
  assert.equal(Store.all().length, 2000);
  assert.deepEqual(Store.top().map(e => e.id), leaders.map(e => e.id));
  assert.ok(Store.all().some(e => e.id === 'later2099'));
});

test('malformed entries in valid JSON do not crash the board or inject names into CSV', () => {
  fresh('.corruptrows');
  mem.set(Store.key(), JSON.stringify([
    null, 'bad', { id: 'bad01', day: today(), score: 'lots', ts: 1 },
    score('safe1', 500, { name: '=SUM(1,1)', acc: 'bad', bestRt: -100 }),
    score('safe1', 999, { name: 'DUP' })
  ]));
  assert.equal(Store.countDay(), 1);
  assert.equal(Store.top()[0].name, 'SUM');
  assert.equal(Store.top()[0].acc, 0);
  assert.equal(Store.dayStats().bestRt, 0);
  assert.equal(Store.csv().split('\r\n').length, 2);
});

test('full storage retains successive scores and removals in memory, then saves them on recovery', () => {
  fresh('.full');
  const first = Store.add(run('ONE', 100));
  const setItem = localStorage.setItem;
  try {
    localStorage.setItem = () => { throw new Error('quota'); };
    const second = Store.add(run('TWO', 200));
    Store.add(run('THR', 300));
    assert.equal(Store.persistent, false);
    Store.invalidate();
    assert.equal(Store.countDay(), 3);
    Store.remove(first.id);
    Store.invalidate();
    assert.deepEqual(Store.top().map(e => e.name), ['THR', 'TWO']);
    assert.ok(Store.all().some(e => e.id === second.id));
    localStorage.setItem = setItem;
    Store.add(run('FOR', 400));
    assert.equal(Store.persistent, true);
    assert.deepEqual(JSON.parse(mem.get(Store.key())).map(e => e.name).sort(), ['FOR', 'THR', 'TWO']);
  } finally { localStorage.setItem = setItem; }
});

test('blocked reads and writes keep every score in the open tab and report memory-only storage', () => {
  fresh('.blocked');
  const getItem = localStorage.getItem, setItem = localStorage.setItem;
  try {
    localStorage.getItem = () => { throw new Error('blocked'); };
    localStorage.setItem = () => { throw new Error('blocked'); };
    Store.add(run('ONE', 100)); Store.add(run('TWO', 200)); Store.invalidate();
    assert.equal(Store.countDay(), 2);
    assert.equal(Store.persistent, false);
    Store.clearDay(); Store.invalidate();
    assert.equal(Store.countDay(), 0);
  } finally { localStorage.getItem = getItem; localStorage.setItem = setItem; }
});

test('an open board receives a memory-only score and a removal through BroadcastChannel', async () => {
  fresh('.bcblocked');
  const peer = new BroadcastChannel('skyflick');
  const getItem = localStorage.getItem, setItem = localStorage.setItem;
  const send = msg => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { stop(); reject(new Error('no board message')); }, 1000);
    const stop = onChange(event => {
      if (event.type === msg.type && event.ns === Store.ns) { clearTimeout(timer); stop(); resolve(); }
    });
    peer.postMessage(msg);
  });
  try {
    localStorage.getItem = () => { throw new Error('blocked'); };
    localStorage.setItem = () => { throw new Error('blocked'); };
    await send({ type: 'score', ns: Store.ns, entry: score('memory1', 900) });
    assert.equal(Store.top()[0].score, 900);
    assert.equal(Store.persistent, false);
    await send({ type: 'remove', ns: Store.ns, id: 'memory1' });
    Store.invalidate();
    assert.equal(Store.countDay(), 0);
  } finally { localStorage.getItem = getItem; localStorage.setItem = setItem; peer.close(); }
});

test('the live row uses storage events when BroadcastChannel is unavailable', async () => {
  const broadcast = globalThis.BroadcastChannel, addListener = globalThis.addEventListener;
  let storageEvent;
  delete globalThis.BroadcastChannel;
  globalThis.addEventListener = (type, fn) => { if (type === 'storage') storageEvent = fn; };
  try {
    const other = await import('../js/store.js?storage-fallback-test');
    other.Store.ns = '.fallback';
    let received;
    other.onChange(msg => { received = msg; });
    other.live({ score: 123, left: 44, run: 45, phase: 0, combo: 1, mult: 1 });
    const value = mem.get('skyflick.v1.live.fallback');
    assert.equal(JSON.parse(value).score, 123);
    storageEvent({ key: 'skyflick.v1.live.fallback', newValue: value });
    assert.equal(received.type, 'live');
    assert.equal(received.score, 123);
  } finally {
    globalThis.BroadcastChannel = broadcast;
    if (addListener) globalThis.addEventListener = addListener; else delete globalThis.addEventListener;
  }
});

test('more than 500 unconfirmed scores remain queued, including through a failed write', async () => {
  await withRelay('.longqueue', async () => {
    const list = Array.from({ length: 600 }, (_, i) => score('queued' + i, i));
    Relay._setPending(list);
    assert.equal(Relay.pending().length, 600);
    const setItem = localStorage.setItem;
    try {
      localStorage.setItem = () => { throw new Error('quota'); };
      Relay._setPending([...Relay.pending(), score('queued600', 600)]);
      assert.equal(Relay.queuePersistent, false);
      assert.equal(Relay.pending().length, 601);
      Relay.unqueue('queued0');
      assert.equal(Relay.pending().length, 600);
      assert.ok(!Relay.pending().some(e => e.id === 'queued0'));
      localStorage.setItem = setItem;
      Relay._setPending(Relay.pending());
      assert.equal(Relay.queuePersistent, true);
      assert.equal(JSON.parse(mem.get(Relay.pendingKey())).length, 600);
    } finally { localStorage.setItem = setItem; }
  });
});

test('a hung request releases the upload lock and retains the score for retry', async () => {
  await withRelay('.timeout', async () => {
    const entry = score('timeout1');
    Relay._setPending([entry]); Relay.on = true;
    globalThis.fetch = async () => new Promise(() => {});
    await Relay.flush();
    assert.equal(Relay._busy, false);
    assert.equal(Relay.on, false);
    assert.equal(Relay.pending()[0].id, entry.id);
    assert.equal(Relay.confirmed(entry.id), false);
    globalThis.fetch = async () => response(201, { ok: true });
    Relay.on = true;
    await Relay.flush();
    assert.equal(Relay.pending().length, 0);
    assert.equal(Relay.confirmed(entry.id), true);
  });
});

test('a hung JSON body also releases the upload lock', async () => {
  await withRelay('.bodytimeout', async () => {
    Relay._setPending([score('body001')]); Relay.on = true;
    globalThis.fetch = async () => ({ ok: true, status: 201, json: async () => new Promise(() => {}) });
    await Relay.flush();
    assert.equal(Relay._busy, false);
    assert.equal(Relay.pending().length, 1);
    assert.equal(Relay.on, false);
  });
});

test('rejected and unacknowledged posts stay queued and never claim confirmation', async () => {
  await withRelay('.rejected', async () => {
    const entry = score('reject01'); Relay._setPending([entry]);
    for (const [status, data] of [[400, { ok: false }], [429, { ok: false }], [500, { ok: false }], [200, { ok: false }]]) {
      Relay.on = true; globalThis.fetch = async () => response(status, data);
      await Relay.flush();
      assert.equal(Relay.pending().length, 1, 'status ' + status);
      assert.equal(Relay.confirmed(entry.id), false);
      assert.ok(Relay.lastError);
    }
    Relay.on = true; globalThis.fetch = async () => response(401, { ok: false });
    await Relay.flush();
    assert.equal(Relay.needsKey, true);
    assert.equal(Relay.pending().length, 1);
  });
});

test('finishing an upload does not discard another score queued while it was in flight', async () => {
  await withRelay('.duringpost', async () => {
    const first = score('post001'), second = score('post002');
    Relay._setPending([first]); Relay.on = true;
    let finish;
    globalThis.fetch = async () => new Promise(resolve => { finish = resolve; });
    const flight = Relay.flush();
    Relay._setPending([...Relay.pending(), second]);
    finish(response(201, { ok: true }));
    await flight;
    assert.deepEqual(Relay.pending().map(e => e.id), [second.id]);
    assert.equal(Relay.confirmed(first.id), true);
    assert.equal(Relay.confirmed(second.id), false);
  });
});

test('a staff-removed retry returns 410 and is removed from the queue and disk', async () => {
  await withRelay('.removedretry', async () => {
    const entry = score('gone001'); Store._save([entry]); Relay._setPending([entry]); Relay.on = true;
    globalThis.fetch = async () => response(410, { ok: false, removed: true });
    await Relay.flush();
    assert.equal(Relay.pending().length, 0);
    assert.equal(Store.countDay(), 0);
    assert.deepEqual(JSON.parse(mem.get(Store.key())), []);
    assert.equal(Relay.confirmed(entry.id), false);
    assert.equal(Relay.retired(entry.id), true);
  });
});

test('partial large-day snapshots apply explicit removals without deleting other retained scores', async () => {
  await withRelay('.partial', async () => {
    const scores = Array.from({ length: 600 }, (_, i) => score('large' + i, i));
    const gone = score('gone600', 9999), local = score('local600', 3);
    Store._save([...scores, gone, local]);
    Relay._setPending([local]); Relay.on = true;
    let requested;
    globalThis.fetch = async url => {
      requested = url;
      return response(200, snapshot(scores, { removed: [gone.id], count: 2500, complete: false }));
    };
    await Relay.pull();
    assert.match(requested, /sync=1&limit=2000/);
    assert.equal(Store.countDay(), 601);
    assert.ok(!Store.all().some(e => e.id === gone.id));
    assert.ok(Store.all().some(e => e.id === local.id));
    assert.equal(Relay.snapshotCount, 2500);
    assert.equal(Relay.snapshotComplete, false);
    assert.equal(Relay.confirmed(scores[0].id), true);
  });
});

test('a persisted clear removes old pending scores but preserves a run after the cutoff', async () => {
  await withRelay('.clearcutoff', async () => {
    const cutoff = Date.now() - 1000;
    const old = score('before1', 100, { ts: cutoff - 1 }), next = score('after01', 200, { ts: cutoff + 1 });
    Store._save([old, next]); Relay._setPending([old, next]); Relay.on = true;
    globalThis.fetch = async () => response(200, snapshot([], { clearedAt: cutoff }));
    await Relay.pull();
    assert.deepEqual(Store.all().map(e => e.id), [next.id]);
    assert.deepEqual(Relay.pending().map(e => e.id), [next.id]);
  });
});

test('a stale snapshot and a stale score event cannot undo a newer staff removal', async () => {
  await withRelay('.stalesnapshot', async () => {
    const originalEvents = globalThis.EventSource, handlers = new Map();
    globalThis.EventSource = class { addEventListener(type, fn) { handlers.set(type, fn); } };
    Relay._events = null;
    try {
      const entry = score('stale01');
      Store._save([entry]); Relay.confirm(entry); Relay.on = true;
      Relay.listen(() => {});
      let finish;
      globalThis.fetch = async () => new Promise(resolve => { finish = resolve; });
      const pull = Relay.pull();
      handlers.get('remove')({ data: JSON.stringify({ id: entry.id }) });
      finish(response(200, snapshot([entry])));
      await pull;
      handlers.get('score')({ data: JSON.stringify(entry) });
      assert.equal(Store.countDay(), 0);
      assert.equal(Relay.confirmed(entry.id), false);
      assert.deepEqual(JSON.parse(mem.get(Store.key())), []);
    } finally {
      Relay._events = null;
      if (originalEvents) globalThis.EventSource = originalEvents; else delete globalThis.EventSource;
    }
  });
});

test('confirmation history is bounded while retaining the latest posted score', async () => {
  await withRelay('.confirmcap', async () => {
    const current = score('current1');
    Relay.confirm(current, true);
    for (let i = 0; i < 2500; i++) Relay.confirm(score('known' + i));
    assert.equal(Relay.accepted().size, 2000);
    assert.equal(Relay.confirmed(current.id), true);
    Relay.retire(current.id); Store.remove(current.id);
    assert.equal(Relay.confirmed(current.id), false);
  });
});

test('stale BroadcastChannel score and sync messages cannot restore a retired score', async () => {
  await withRelay('.retiredchannel', async () => {
    const entry = score('retired1');
    Store._save([entry]); Relay.confirm(entry, true);
    Relay.retire(entry.id); Store.remove(entry.id);
    const peer = new BroadcastChannel('skyflick');
    try {
      for (const type of ['score', 'sync']) {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => { stop(); reject(new Error('no channel message')); }, 1000);
          const stop = onChange(msg => {
            if (msg.type === type && msg.ns === Store.ns) { clearTimeout(timer); stop(); resolve(); }
          });
          peer.postMessage({ type, ns: Store.ns, entry });
        });
        assert.equal(Store.countDay(), 0, type);
        assert.equal(Relay.confirmed(entry.id), false, type);
        assert.deepEqual(JSON.parse(mem.get(Store.key())), [], type);
      }
    } finally { peer.close(); }
  });
});

test('a day clear removes the last-posted confirmation marker and preserves later confirmations', async () => {
  await withRelay('.clearmarker', async () => {
    const cutoff = Date.now() - 1000;
    const before = score('marker01', 100, { ts: cutoff - 1 });
    const after = score('marker02', 200, { ts: cutoff + 1 });
    Store._save([before, after]);
    Relay.confirm(before, true); Relay.confirm(after);
    assert.equal(Relay.confirmed(before.id), true);
    Relay.retireDay(today(), cutoff);
    Store.clearDay(today(), cutoff);
    assert.equal(Relay.confirmed(before.id), false);
    assert.equal(Relay.confirmed(after.id), true);
    assert.deepEqual(Store.all().map(e => e.id), [after.id]);
    Relay.confirm(before, true);
    assert.equal(Relay.confirmed(before.id), false);
  });
});

test('a run\'s pace is kept only as well-formed text, and a bad pace never costs the score', () => {
  fresh('.pace');
  const good = '0.' + Array(13).fill('a1').join('.') + '.dw'; // last sample is the score, 500
  Store._save([score('pace1', 500, { pace: good }), score('pace2', 400, { pace: [1, 2, 3] }), score('pace3', 300, { pace: 'nope' }), score('pace4', 200, { pace: good + '.zz' }), score('pace5', 100)]);
  const byId = Object.fromEntries(Store.all().map(e => [e.id, e]));
  assert.equal(byId.pace1.pace, good);
  for (const id of ['pace2', 'pace3', 'pace4', 'pace5']) {
    assert.ok(byId[id], id + ' is still on the board');
    assert.equal('pace' in byId[id], false);
  }
});

test('everything a station stores or uploads for a score is a flat value the relay can parse', async () => {
  await withRelay('.flat', async () => {
    const e = Store.add(run('SKY', 4321, { pace: '0.' + Array(13).fill('2s').join('.') + '.' + (4321).toString(36) }));
    assert.equal(e.pace.split('.').length, 15);
    const queued = JSON.parse(mem.get('skyflick.v1.scores.flat.pending'));
    assert.equal(queued.length, 1);
    for (const list of [queued, JSON.parse(mem.get('skyflick.v1.scores.flat'))]) {
      for (const [field, value] of Object.entries(list[0])) assert.ok(['string', 'number'].includes(typeof value), field);
    }
  });
});

test('one day keeps separate rankings for each sky and rules version, with legacy scores archived', () => {
  fresh('.contexts');
  const context = { sky: 'BOOTH-A', rules: 'sky-v2' };
  const entries = [
    score('ctx01', 200, { ...context, name: 'ONE' }),
    score('ctx02', 400, { ...context, name: 'TWO' }),
    score('ctx03', 9000, { sky: 'BOOTH-B', rules: 'sky-v2' }),
    score('ctx04', 8000, { sky: 'BOOTH-A', rules: 'sky-v1' }),
    score('ctx05', 10000)
  ];
  Store._save(entries);
  assert.deepEqual(Store.top(today(), 10, context).map(e => e.id), ['ctx02', 'ctx01']);
  assert.deepEqual(Store.top(today(), 10, { sky: 'BOOTH-B', rules: 'sky-v2' }).map(e => e.id), ['ctx03']);
  assert.deepEqual(Store.top(today(), 10, context).map(e => e.id), ['ctx02', 'ctx01']);
  assert.equal(Store.rankFor(300, today(), context), 2);
  assert.equal(Store.rankOf(entries[0]), 2);
  assert.equal(Store.rankOf(entries[2]), 1);
  assert.equal(Store.rankOf(entries[4]), 1);
  assert.equal(Store.countDay(today(), context), 2);
  assert.equal(Store.dayStats(today(), context).best, 400);
  assert.equal(Store.countDay(), 5); // unfiltered archive queries keep every context
  assert.equal(Store.all().find(e => e.id === 'ctx05').sky, undefined);
  assert.ok(Store.csv().includes(',BOOTH-A,sky-v2'));
});

test('partial or malformed context is rejected instead of being relabelled as this sky', () => {
  fresh('.badcontext');
  Store._save([
    score('validctx', 10, { sky: 'BOOTH-A', rules: 'sky-v2' }),
    score('legacy01', 20),
    score('badsky1', 30, { sky: 'BOOTH-A' }),
    score('badrule1', 40, { rules: 'sky-v2' }),
    score('badrule2', 50, { sky: 'BOOTH-A', rules: '' }),
    score('badsky2', 60, { sky: '=SUM(1,2)', rules: 'sky-v2' })
  ]);
  assert.deepEqual(Store.all().map(e => e.id), ['validctx', 'legacy01']);
  assert.deepEqual(Store.top(today(), 10, { sky: 'BOOTH-A' }), []);
  assert.throws(() => Store.add(run('BAD', 100, { sky: 'BOOTH-A' })), /invalid score/);
});

test('a run keeps its start date when the supplied day differs from the save date', () => {
  fresh('.startday');
  const context = { sky: '2020-01-01', rules: 'sky-v2' };
  const entry = Store.add(run('OLD', 100, { ...context, day: '2020-01-01' }));
  assert.equal(entry.day, '2020-01-01');
  assert.equal(Store.countDay(today(), context), 0);
  assert.equal(Store.countDay('2020-01-01', context), 1);
  assert.equal(Store.rankOf(entry), 1);
});

test('the bounded display keeps leaders from another sky when one context produces many scores', () => {
  fresh('.contextcap');
  const first = score('skyfirst', 500, { ts: 1, sky: 'FIRST', rules: 'sky-v2' });
  const later = Array.from({ length: 2100 }, (_, i) => score('ctxlater' + i, 10000 + i, {
    ts: i + 2, sky: 'SECOND', rules: 'sky-v2'
  }));
  Store._save([first, ...later]);
  assert.equal(Store.all().length, Store.cap);
  assert.equal(Store.top(today(), 1, { sky: 'FIRST', rules: 'sky-v2' })[0].id, first.id);
  assert.equal(Store.top(today(), 1, { sky: 'SECOND', rules: 'sky-v2' })[0].id, 'ctxlater2099');
});

test('pace must stay within bounds and finish on its own score without requiring monotonic scores', () => {
  fresh('.pacefinal');
  const pack = values => values.map(v => v.toString(36)).join('.');
  const valid = pack([...Array(13).fill(700), 400, 500]); // a storm can lower a score
  Store._save([
    score('paceok', 500, { pace: valid }),
    score('paceend', 499, { pace: valid }),
    score('pacemax', 500, { pace: pack([1000001, ...Array(13).fill(0), 500]) })
  ]);
  assert.equal(Store.all()[0].pace, valid);
  assert.equal(Store.all()[1].pace, undefined);
  assert.equal(Store.all()[2].pace, undefined);
  assert.equal(Store.countDay(), 3);
});

test('a complete scoped snapshot cannot remove other skies, other rules or legacy scores', () => {
  fresh('.scopedsync');
  const context = { sky: 'BOOTH-A', rules: 'sky-v2' };
  const kept = score('scope001', 100, context);
  Store._save([
    kept, score('scope002', 200, context),
    score('scope003', 300, { sky: 'BOOTH-B', rules: 'sky-v2' }),
    score('scope004', 400, { sky: 'BOOTH-A', rules: 'sky-v1' }), score('scope005', 500)
  ]);
  Store.sync(today(), [kept], true, new Set(), Date.now(), 0, context);
  assert.deepEqual(Store.all().map(e => e.id), ['scope001', 'scope003', 'scope004', 'scope005']);
  assert.equal(Store.countDay(today(), context), 1);
});

test('relay snapshots request the active sky and rules and keep its recorded pace', async () => {
  await withRelay('.contextpull', async () => {
    const context = { sky: 'BOOTH-A', rules: 'sky-v2' };
    const pace = Array(14).fill('0').join('.') + '.dw';
    const entry = score('remote01', 500, { ...context, pace });
    Relay.context = () => context;
    Relay.on = true;
    let requested;
    globalThis.fetch = async url => { requested = url; return response(200, snapshot([entry])); };
    await Relay.pull();
    assert.ok(requested.endsWith('&sky=BOOTH-A&rules=sky-v2'));
    assert.equal(Store.top(today(), 1, context)[0].pace, pace);
    assert.equal(Relay.confirmed(entry.id), true);
  });
});

test('a snapshot started for an old sky is ignored after the selected sky changes', async () => {
  await withRelay('.contextswitch', async () => {
    let context = { sky: 'BOOTH-A', rules: 'sky-v2' };
    Relay.context = () => context;
    Relay.on = true;
    const entry = score('switch01', 500, context);
    let finish;
    globalThis.fetch = async () => new Promise(resolve => { finish = resolve; });
    const pending = Relay.pull();
    context = { sky: 'BOOTH-B', rules: 'sky-v2' };
    finish(response(200, snapshot([entry])));
    await pending;
    assert.equal(Store.all().length, 0);
    assert.equal(Relay.confirmed(entry.id), false);
  });
});

