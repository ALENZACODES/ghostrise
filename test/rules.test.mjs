// Game rules. Run from the repo root with:  node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../js/rules.js';

test('multiplier: +0.5 for every 5 hits in a row, capped at x4', () => {
  assert.deepEqual([0, 4, 5, 9, 10, 29, 30, 31, 500].map(R.multFor), [1, 1, 1.5, 1.5, 2, 3.5, 4, 4, 4]);
  assert.equal(R.multFor(-3), 1);
});

test('speed: full marks at 200 ms or faster, none at 1100 ms or slower', () => {
  assert.equal(R.speedFor(0), 1);
  assert.equal(R.speedFor(200), 1);
  assert.equal(R.speedFor(650), 0.5);
  assert.equal(R.speedFor(1100), 0);
  assert.equal(R.speedFor(5000), 0);
});

test('cloud points: 60 to 300 by speed, times the multiplier', () => {
  assert.equal(R.puffPoints(150, 1), 300);
  assert.equal(R.puffPoints(1100, 1), 60);
  assert.equal(R.puffPoints(650, 1), 180);
  assert.equal(R.puffPoints(650, 5), 270);   // x1.5
  assert.equal(R.puffPoints(200, 30), 1200); // x4
});

test('a slower pop never scores more than a faster one', () => {
  for (const combo of [1, 7, 30]) {
    let prev = Infinity;
    for (let rt = 0; rt <= 1500; rt += 25) { const p = R.puffPoints(rt, combo); assert.ok(p <= prev, rt + ' ms at combo ' + combo); prev = p; }
  }
});

test('comet: 500 times the multiplier', () => {
  assert.equal(R.cometPoints(1), 500);
  assert.equal(R.cometPoints(12), 1000);
  assert.equal(R.cometPoints(40), 2000);
});

test('titles change at their thresholds', () => {
  assert.equal(R.titleFor(0), 'Cloud Hopper');
  assert.equal(R.titleFor(7999), 'Cloud Hopper');
  assert.equal(R.titleFor(8000), 'Jet Stream');
  assert.equal(R.titleFor(16000), 'Thunder Flick');
  assert.equal(R.titleFor(26000), 'Sky Captain');
  assert.equal(R.titleFor(37999), 'Sky Captain');
  assert.equal(R.titleFor(38000), 'Stratos Legend');
  assert.equal(R.titleFor(250000), 'Stratos Legend');
});

test('phases: FLICK, TRACK and STORM each take a third of the run', () => {
  assert.deepEqual([0, 14.99, 15, 29.99, 30, 44.9].map(t => R.phaseAt(t)), [0, 0, 1, 1, 2, 2]);
  assert.deepEqual([0, 3.9, 4, 8].map(t => R.phaseAt(t, 12)), [0, 0, 1, 2]);
});

test('accuracy is a whole percentage and survives a run with no shots', () => {
  assert.equal(R.accuracy(0, 0), 0);
  assert.equal(R.accuracy(140, 141), 99);
  assert.equal(R.accuracy(1, 3), 33);
});

test('median', () => {
  assert.equal(R.median([]), 0);
  assert.equal(R.median([300]), 300);
  assert.equal(R.median([500, 300, 400]), 400);
  assert.equal(R.median([300, 400, 500, 1000]), 450);
});

test('flick stats: the 120 ms display filter applies to median and fastest', () => {
  assert.deepEqual(R.flickStats([]), { median: 0, fastest: 0 });
  assert.deepEqual(R.flickStats([96, 310, 290, 330]), { median: 310, fastest: 290 });
  assert.deepEqual(R.flickStats([40, 60]), { median: 0, fastest: 0 });
  assert.equal(R.flickStats([120]).fastest, 120);
});

test('initials: upper case, letters and digits, three at most', () => {
  assert.equal(R.cleanName('jhk'), 'JHK');
  assert.equal(R.cleanName(' a b c d'), 'ABC');
  assert.equal(R.cleanName('x-1!'), 'X1');
  assert.equal(R.cleanName('J  '), 'J');
});

test('initials: nothing usable becomes ???', () => {
  for (const raw of ['', '   ', '???', '!!', null, undefined]) assert.equal(R.cleanName(raw), R.ANON);
});

test('initials: blocked words become ???, also when spelled with digits', () => {
  for (const raw of ['ASS', 'ass', 'A55', '455', 'KKK', '5EX', 'FUK', 'N1G']) assert.equal(R.cleanName(raw), R.ANON, raw);
  for (const raw of ['SKY', 'BOT', 'AAA', 'C9', 'JHK', 'GG', '777']) assert.equal(R.cleanName(raw), raw, raw);
});

test('the block list is sane: three letters each, no repeats, sorted', () => {
  assert.ok(R.BLOCKED.length >= 40);
  for (const w of R.BLOCKED) assert.match(w, /^[A-Z]{3}$/);
  assert.equal(new Set(R.BLOCKED).size, R.BLOCKED.length);
  assert.deepEqual(R.BLOCKED, [...R.BLOCKED].sort());
});

test('the relay (Java) and the game (JavaScript) block exactly the same words', () => {
  const java = readFileSync(new URL('../server/src/dev/ghostrise/relay/Names.java', import.meta.url), 'utf8');
  const set = java.slice(java.indexOf('Set.of('), java.indexOf(');', java.indexOf('Set.of(')));
  const words = [...set.matchAll(/"([A-Z0-9]{3})"/g)].map(m => m[1]).sort();
  assert.deepEqual(words, [...R.BLOCKED].sort());
});

test('the relay and the game agree on how digits read as letters', () => {
  const java = readFileSync(new URL('../server/src/dev/ghostrise/relay/Names.java', import.meta.url), 'utf8');
  const pairs = [...java.matchAll(/case '(\d)' -> '([A-Z])'/g)].map(m => m[1] + m[2]).sort();
  assert.deepEqual(pairs, ['0O', '1I', '3E', '4A', '5S', '7T', '8B']);
  assert.equal(R.canon('0134578'), 'OIEASTB');
  assert.equal(R.canon('269'), '269');
});

// ----- one sky for every pilot -----
test('sky: the hash and the generator are the published recipes and stay put', () => {
  assert.equal(R.hash32(''), 0x811c9dc5);
  assert.equal(R.hash32('a'), 0xe40c292c);
  assert.equal(R.hash32('foobar'), 0xbf9cf968);
  const a = R.seeded(12345), b = R.seeded(12345), c = R.seeded(12346);
  const first = [a(), a(), a()];
  assert.deepEqual([b(), b(), b()], first);
  assert.notDeepEqual([c(), c(), c()], first);
  for (const v of first) assert.ok(v >= 0 && v < 1);
});

test('sky: the same label always gives the same clouds, storms and comets', () => {
  const a = R.skySpot('2026-12-14', 'puff', 7);
  assert.deepEqual(R.skySpot('2026-12-14', 'puff', 7), a);
  assert.equal(a.tries.length, R.SPOT_TRIES);
  for (const [u, v] of a.tries) assert.ok(u >= 0 && u < 1 && v >= 0 && v < 1);
  assert.ok(a.angle >= 0 && a.angle < Math.PI * 2);
  assert.deepEqual(R.skyStorms('2026-12-14'), R.skyStorms('2026-12-14'));
  assert.deepEqual(R.skyComet('2026-12-14', 2), R.skyComet('2026-12-14', 2));
});

test('sky: another label, another kind or another cloud number gives other spots', () => {
  const base = JSON.stringify(R.skySpot('2026-12-14', 'puff', 0));
  assert.notEqual(JSON.stringify(R.skySpot('2026-12-15', 'puff', 0)), base);
  assert.notEqual(JSON.stringify(R.skySpot('2026-12-14', 'storm', 0)), base);
  assert.notEqual(JSON.stringify(R.skySpot('2026-12-14', 'puff', 1)), base);
  assert.notDeepEqual(R.skyStorms('2026-12-15'), R.skyStorms('2026-12-14'));
});

test('sky: the n-th cloud does not depend on how many clouds were asked for before it', () => {
  const direct = R.skySpot('FINALS', 'puff', 30);
  for (let n = 0; n < 30; n++) R.skySpot('FINALS', 'puff', n);
  assert.deepEqual(R.skySpot('FINALS', 'puff', 30), direct);
});

test('sky: first-choice spots use the whole field', () => {
  const quarters = [0, 0, 0, 0];
  for (let n = 0; n < 400; n++) {
    const [u, v] = R.skySpot('SPREAD', 'puff', n).tries[0];
    quarters[(u < 0.5 ? 0 : 1) + (v < 0.5 ? 0 : 2)]++;
  }
  for (const count of quarters) assert.ok(count > 60 && count < 140, String(quarters));
});

test('sky: storms start with the STORM phase and arrive 0.9 to 1.5 seconds apart', () => {
  for (const run of [45, 12]) {
    const times = R.skyStorms('2026-12-14', run);
    assert.equal(times[0], run * 2 / 3);
    for (let i = 1; i < times.length; i++) {
      const gap = times[i] - times[i - 1];
      assert.ok(gap >= 0.9 && gap <= 1.5 + 1e-9, String(gap));
    }
    assert.ok(times.at(-1) < run && run - times.at(-1) <= 1.5 + 1e-9);
  }
});

test('sky: a comet has a side, a height inside its band and a small drift', () => {
  const sides = new Set();
  for (let n = 0; n < 40; n++) {
    const c = R.skyComet('2026-12-14', n);
    sides.add(c.fromLeft);
    assert.ok(c.height >= 0 && c.height < 1 && c.drift >= -0.5 && c.drift < 0.5);
  }
  assert.equal(sides.size, 2);
});

test('sky: a label is upper case letters, digits and hyphens, sixteen at most', () => {
  assert.equal(R.cleanSky(' finals-2 '), 'FINALS-2');
  assert.equal(R.cleanSky('2026-12-14'), '2026-12-14');
  assert.equal(R.cleanSky('a/b?c=<d>'), 'ABCD');
  assert.equal(R.cleanSky('x'.repeat(40)).length, 16);
  for (const raw of [null, undefined, '', '!!']) assert.equal(R.cleanSky(raw), '');
});

test('sky anchors stay inside the field and are reproduced from their planned predecessors', () => {
  for (const [width, height] of [[1280, 720], [1920, 1080], [390, 844], [844, 390]]) {
    const radius = Math.max(26, Math.min(width, height) / 20);
    let previous = null;
    const first = [];
    for (let n = 0; n < 50; n++) {
      const point = R.skyPosition(R.skySpot('FINALS', 'puff-1', n), width, height, radius, previous);
      assert.ok(point.x >= radius && point.x <= width - radius);
      assert.ok(point.y >= 110 + radius && point.y <= height * 0.86 - radius);
      first.push(point);
      previous = point;
    }
    previous = null;
    for (let n = 0; n < first.length; n++) {
      const point = R.skyPosition(R.skySpot('FINALS', 'puff-1', n), width, height, radius, previous);
      assert.deepEqual(point, first[n]);
      previous = point;
    }
  }
});

// ----- pace and the ghost race -----
test('pace: straight lines between samples, flat after the last one', () => {
  const pace = Array.from({ length: R.PACE_POINTS }, (_, i) => (i + 1) * 100);
  assert.equal(R.paceAt(pace, 0), 0);
  assert.equal(R.paceAt(pace, -2), 0);
  assert.equal(R.paceAt(pace, 1.5), 50);
  assert.equal(R.paceAt(pace, 3), 100);
  assert.equal(R.paceAt(pace, 4.5), 150);
  assert.equal(R.paceAt(pace, 45), 1500);
  assert.equal(R.paceAt(pace, 60), 1500);
  assert.equal(R.paceAt(pace, 6, 90), 100); // a 90-second run has its first sample at second 6
  assert.equal(R.paceAt([], 10), 0);
});

test('pace: a short run is filled with its final score and always ends on it', () => {
  const pace = R.closePace([0, 340, 900, 1800], 2600);
  assert.equal(pace.length, R.PACE_POINTS);
  assert.deepEqual(pace.slice(0, 5), [0, 340, 900, 1800, 2600]);
  assert.equal(pace.at(-1), 2600);
  const long = R.closePace(Array(20).fill(7), 9);
  assert.equal(long.length, R.PACE_POINTS);
  assert.equal(long.at(-1), 9);
});

test('pace: packed as flat text and read back; anything else is refused', () => {
  const pace = R.closePace([0, 340, 900, 1800], 2600);
  const text = R.packPace(pace);
  assert.equal(typeof text, 'string');
  assert.match(text, /^[0-9a-z.]+$/);
  assert.ok(R.isPace(text));
  assert.deepEqual(R.unpackPace(text), pace);
  const bad = [null, undefined, 5, [], pace, '', 'abc', text + '.1', text.slice(2), text.toUpperCase(), text.replace('.', ','), 'zzzzz.' + text.slice(2)];
  for (const value of bad) { assert.equal(R.isPace(value), false, String(value)); assert.equal(R.unpackPace(value), null); }
});

test('pace: the steady shape rises to the whole score and starts slowly', () => {
  assert.equal(R.STEADY.length, R.PACE_POINTS);
  assert.equal(R.STEADY.at(-1), 1);
  assert.ok(R.STEADY[0] > 0);
  for (let i = 1; i < R.STEADY.length; i++) assert.ok(R.STEADY[i] > R.STEADY[i - 1]);
  assert.ok(R.STEADY[4] < 1 / 3, 'the multiplier builds, so the first third of a run earns less than a third');
  assert.equal(R.modelPace(8000).at(-1), 8000);
  assert.equal(R.modelPace(0).every(v => v === 0), true);
});

test('ghosts: recorded samples are used only when they end on the entry\'s own score', () => {
  const pace = R.closePace([100, 200], 500);
  const good = R.ghostOf({ name: 'ABC', score: 500, pace: R.packPace(pace) });
  assert.equal(good.recorded, true);
  assert.deepEqual(good.pace, pace);
  for (const entry of [{ name: 'ABC', score: 600, pace: R.packPace(pace) }, { name: 'ABC', score: 500 }, { name: 'ABC', score: 500, pace: 'junk' }]) {
    const ghost = R.ghostOf(entry);
    assert.equal(ghost.recorded, false);
    assert.deepEqual(ghost.pace, R.modelPace(entry.score));
  }
});

test('ghosts: on an empty board Nim flies the steady pace to the Jet Stream threshold', () => {
  const nim = R.houseGhost();
  assert.equal(nim.name, 'NIM');
  assert.equal(nim.house, true);
  assert.equal(nim.score, R.NIM_PAR);
  assert.equal(R.titleFor(R.NIM_PAR), 'Jet Stream');
  assert.equal(R.titleFor(R.NIM_PAR - 1), 'Cloud Hopper');
  assert.deepEqual(nim.pace, R.modelPace(R.NIM_PAR));
});

const evenPace = score => ({ name: 'G' + score, score, pace: Array.from({ length: R.PACE_POINTS }, (_, i) => score * (i + 1) / R.PACE_POINTS) });

test('race: you start last and finish on the rank the board will give', () => {
  const ghosts = [evenPace(30000), evenPace(20000), evenPace(10000)];
  const start = R.raceAt(ghosts, 0, 0);
  assert.equal(start.place, 4);
  assert.equal(start.of, 4);
  assert.equal(R.raceAt(ghosts, 45, 25000).place, 2);
  assert.equal(R.raceAt(ghosts, 45, 20000).place, 3, 'a tie goes to the earlier flight');
  assert.equal(R.raceAt(ghosts, 45, 20001).place, 2);
  assert.equal(R.raceAt(ghosts, 45, 5).place, 4);
});

test('race: it names the nearest ghost ahead and the nearest behind, with the gaps', () => {
  const ghosts = [evenPace(30000), evenPace(20000), evenPace(10000)];
  const mid = R.raceAt(ghosts, 45, 25000);
  assert.equal(mid.chase.name, 'G30000');
  assert.equal(mid.gap, 5000);
  assert.equal(mid.behind.name, 'G20000');
  assert.equal(mid.lead, 5000);
  const lead = R.raceAt(ghosts, 45, 40000);
  assert.equal(lead.place, 1);
  assert.equal(lead.chase, null);
  assert.equal(lead.gap, 0);
  assert.equal(lead.behind.name, 'G30000');
  assert.equal(lead.lead, 10000);
  assert.deepEqual(R.raceAt([], 10, 500), { place: 1, of: 1, chase: null, gap: 0, behind: null, lead: 0 });
});

test('race: mid-run a score is judged against where each ghost was at that second', () => {
  const ghosts = [evenPace(20000), evenPace(10000)];
  const half = R.raceAt(ghosts, 22.5, 9000); // the ghosts held 10,000 and 5,000 at this point
  assert.equal(half.place, 2);
  assert.equal(half.chase.name, 'G20000');
  assert.equal(half.gap, 1000);
  assert.equal(R.raceAt(ghosts, 45, 9000).place, 3);
});

// ----- flight report -----
test('flight report: pips follow the published steps', () => {
  assert.deepEqual([0, 300, 350, 351, 450, 550, 700, 701, 2000].map(R.flickPips), [0, 5, 5, 4, 4, 3, 2, 1, 1]);
  assert.deepEqual([[0, 0], [9, 10], [8, 10], [7, 10], [6, 10], [5, 10], [0, 10]].map(([h, s]) => R.trackPips(h, s)), [0, 5, 4, 3, 2, 1, 1]);
  assert.equal(R.stormPips(0, 0, 0), 0);
  assert.equal(R.stormPips(0, 10, 12), 5);
  assert.equal(R.stormPips(1, 10, 12), 3);
  assert.equal(R.stormPips(2, 10, 13), 2);
  assert.equal(R.stormPips(5, 10, 16), 1);
  assert.equal(R.stormPips(0, 3, 3), 3, 'three pops are too few to call a phase clean');
});

test('flight report: one line for each phase and a tip for the weakest one flown', () => {
  const rep = R.flightReport({ flickMs: 412, track: { hits: 14, shots: 18 }, storm: { hits: 11, shots: 14, stormHits: 1, dodged: 9 }, combo: 17 });
  assert.deepEqual(rep.flick, { pips: 4, line: '412 ms median' });
  assert.deepEqual(rep.track, { pips: 3, line: '78% of shots landed' });
  assert.deepEqual(rep.storm, { pips: 3, line: '1 storm hit, 9 dodged' });
  assert.match(rep.tip, /^Storm tip/);
  assert.equal(R.flightReport({ flickMs: 500, track: { hits: 1, shots: 2 }, storm: { hits: 9, shots: 12, stormHits: 2, dodged: 4 }, combo: 5 }).storm.line, '2 storms hit, 4 dodged');
});

test('flight report: a phase that was not flown is said so and is not judged', () => {
  const early = R.flightReport({ flickMs: 380, track: { hits: 0, shots: 0 }, storm: { hits: 0, shots: 0, stormHits: 0, dodged: 0 }, combo: 6 });
  assert.equal(early.track.line, 'phase not flown');
  assert.equal(early.storm.line, 'phase not flown');
  assert.equal(early.track.pips + early.storm.pips, 0);
  assert.match(early.tip, /^Clean flight/);
  const none = R.flightReport({ flickMs: 0, track: { hits: 0, shots: 0 }, storm: { hits: 0, shots: 0, stormHits: 0, dodged: 0 }, combo: 1 });
  assert.equal(none.flick.line, 'no timed flicks');
  assert.match(none.tip, /^Pop a happy cloud/);
});

test('flight report: entering a phase without shooting does not say it was never flown or award pips', () => {
  const report = R.flightReport({ flickMs: 380, track: { hits: 0, shots: 0, entered: true },
    storm: { hits: 0, shots: 0, entered: true, stormHits: 0, dodged: 6 }, combo: 6 });
  assert.deepEqual(report.track, { pips: 0, line: 'no shots taken' });
  assert.deepEqual(report.storm, { pips: 0, line: '6 dodged; no shots' });
  const notReached = R.flightReport({ flickMs: 380, track: { hits: 0, shots: 0, entered: false },
    storm: { hits: 0, shots: 0, entered: false, stormHits: 0, dodged: 0 }, combo: 6 });
  assert.equal(notReached.storm.line, 'phase not flown');
});

test('flight report: the tip names the weakest phase; ties go storm, track, flick', () => {
  assert.match(R.flightTip(2, 4, 5, 12), /^Flick tip/);
  assert.match(R.flightTip(5, 2, 5, 12), /^Track tip/);
  assert.match(R.flightTip(5, 5, 1, 12), /^Storm tip/);
  assert.match(R.flightTip(3, 3, 3, 12), /^Storm tip/);
  assert.match(R.flightTip(3, 3, 5, 12), /^Track tip/);
  assert.match(R.flightTip(5, 5, 5, 12), /hold the combo/);
  assert.match(R.flightTip(5, 4, 5, 30), /full multiplier/);
  for (const tip of [R.flightTip(1, 1, 1, 0), R.flightTip(5, 1, 5, 0), R.flightTip(1, 5, 5, 0), R.flightTip(5, 5, 5, 0), R.flightTip(5, 5, 5, 40), R.flightTip(0, 0, 0, 0)]) {
    assert.ok(tip.length <= 90, tip);
  }
});

// ----- take-home ghost -----
test('take-home ghost: a run packs into a short code and reads back within ten points', () => {
  const pace = R.closePace([120, 480, 1310, 2500, 4020, 5990, 8140, 10110, 12480, 14900, 17250, 19800, 22240, 24870], 27310);
  const code = R.ghostCode('SKY', 27310, pace);
  assert.match(code, /^[A-Za-z0-9.]+$/, 'safe in a link without escaping');
  assert.ok(code.length <= 70, code);
  const ghost = R.readGhost(code);
  assert.equal(ghost.name, 'SKY');
  assert.equal(ghost.score, 27310);
  assert.equal(ghost.linked, true);
  assert.equal(ghost.pace.length, R.PACE_POINTS);
  assert.equal(ghost.pace.at(-1), 27310);
  ghost.pace.slice(0, -1).forEach((v, i) => assert.ok(Math.abs(v - pace[i]) <= 5, i + ': ' + v));
});

test('take-home ghost: no initials reads back as ???, and a blocked word never comes back', () => {
  const code = R.ghostCode(R.ANON, 900, R.modelPace(900));
  assert.ok(code.startsWith('.'));
  assert.equal(R.readGhost(code).name, R.ANON);
  assert.equal(R.readGhost('ASS' + code).name, R.ANON);
});

test('take-home ghost: damaged or oversized codes are refused', () => {
  const code = R.ghostCode('SKY', 5000, R.modelPace(5000));
  assert.ok(R.readGhost(code));
  const bad = [null, undefined, 42, '', 'SKY', 'SKY.zz', code + '.1', code.split('.').slice(0, -1).join('.'), code.replace('SKY', 'SKYE'),
    code.replace('SKY', '<b>'), code.replace('.', '..'), code.toUpperCase(), 'A.zzzz' + '.1'.repeat(14), 'A'.repeat(101)];
  for (const value of bad) assert.equal(R.readGhost(value), null, String(value));
});

test('challenge by score: the older link and the board\'s warm-up code fly the steady pace', () => {
  for (const raw of [null, undefined, '', '0', 'abc', '-50']) assert.equal(R.friendGhost(raw), null);
  const named = R.friendGhost('21400', 'jet');
  assert.equal(named.name, 'JET');
  assert.equal(named.score, 21400);
  assert.deepEqual(named.pace, R.modelPace(21400));
  assert.equal(named.unnamed, false);
  const friend = R.friendGhost('21400');
  assert.equal(friend.name, 'FRIEND');
  assert.equal(friend.unnamed, true);
  assert.equal(R.friendGhost('21400', 'ass').unnamed, true);
  assert.equal(R.friendGhost('99999999').score, 1000000);
});


// ----- the climb -----
const flight = (id, name, score, ts, more = {}) => ({ id, name, score, ts, rt: 0, ...more });

test('climb: layers sit at 50,000 and at every doubling, named first and numbered after', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(R.climbFloor), [0, 50000, 100000, 200000, 400000, 800000, 1600000, 3200000]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 9].map(R.climbName), ['RUNWAY', 'CLOUD DECK', 'THUNDERHEADS', 'STRATOSPHERE', 'AURORA', 'LOW ORBIT', 'MOON', 'DEEP SKY 1', 'DEEP SKY 3']);
  assert.equal(new Set(R.CLIMB_LAYERS).size, R.CLIMB_LAYERS.length);
  for (const name of R.CLIMB_LAYERS) assert.equal(R.TITLES.some(([, title]) => title.toUpperCase() === name), false, name + ' would read as a score title');
});

test('climb: an altitude knows its layer, the next one and the share of the way there', () => {
  assert.deepEqual(R.climbAt(0), { total: 0, layer: 0, name: 'RUNWAY', floor: 0, next: 50000, nextName: 'CLOUD DECK', toNext: 50000, part: 0 });
  assert.deepEqual(R.climbAt(49999), { total: 49999, layer: 0, name: 'RUNWAY', floor: 0, next: 50000, nextName: 'CLOUD DECK', toNext: 1, part: 49999 / 50000 });
  assert.deepEqual(R.climbAt(50000), { total: 50000, layer: 1, name: 'CLOUD DECK', floor: 50000, next: 100000, nextName: 'THUNDERHEADS', toNext: 50000, part: 0 });
  const high = R.climbAt(300000);
  assert.equal(high.name, 'STRATOSPHERE');
  assert.equal(high.nextName, 'AURORA');
  assert.equal(high.part, 0.5);
  assert.equal(R.climbAt(-5).total, 0);
  assert.equal(R.climbAt(NaN).total, 0);
  const far = R.climbAt(2000 * 1000000); // a full browser store of maximum scores still has a next layer
  assert.ok(far.layer > R.CLIMB_LAYERS.length && far.next > far.total && far.part >= 0 && far.part < 1);
  assert.match(far.nextName, /^DEEP SKY \d+$/);
});

test('climb: flights add up oldest first, and the flight that crosses a layer is named for it', () => {
  const day = [
    flight('c', 'KAI', 30000, 3000),
    flight('a', 'MIA', 20000, 1000),
    flight('b', '???', 29999, 2000),
    flight('d', 'JET', 21000, 4000)
  ];
  const climb = R.climbOf(day);
  assert.equal(climb.total, 100999);
  assert.equal(climb.flights, 4);
  assert.equal(climb.name, 'THUNDERHEADS');
  assert.deepEqual(climb.breakers, [
    { layer: 1, name: 'CLOUD DECK', pilot: 'KAI', ts: 3000, id: 'c' },
    { layer: 2, name: 'THUNDERHEADS', pilot: 'JET', ts: 4000, id: 'd' }
  ]);
  assert.deepEqual(R.climbOf([...day].reverse()), climb, 'the order the store hands them over does not matter');
  assert.deepEqual(R.climbOf([]), { ...R.climbAt(0), flights: 0, breakers: [] });
});

test('climb: one big flight can carry the booth through two layers, and a removed score takes its lift with it', () => {
  const day = [flight('a', 'MIA', 40000, 1000), flight('b', 'ACE', 70000, 2000), flight('c', 'KAI', 5000, 3000)];
  const climb = R.climbOf(day);
  assert.deepEqual(climb.breakers.map(b => [b.name, b.pilot]), [['CLOUD DECK', 'ACE'], ['THUNDERHEADS', 'ACE']]);
  const after = R.climbOf(day.filter(e => e.id !== 'b'));
  assert.equal(after.total, 45000);
  assert.equal(after.layer, 0);
  assert.deepEqual(after.breakers, []);
});

test('climb: flights saved in the same millisecond keep one order', () => {
  const a = flight('aa', 'ONE', 25000, 500), b = flight('ab', 'TWO', 25000, 500);
  assert.equal(R.climbOf([a, b]).breakers[0].pilot, 'TWO');
  assert.equal(R.climbOf([b, a]).breakers[0].pilot, 'TWO');
});

test('climb: the lift of one flight and the highest layer it reaches', () => {
  const plain = R.climbGain(10000, 6420);
  assert.equal(plain.gain, 6420);
  assert.equal(plain.broke, '');
  assert.equal(plain.to.toNext, 33580);
  assert.equal(plain.to.nextName, 'CLOUD DECK');
  assert.equal(R.climbGain(49000, 1000).broke, 'CLOUD DECK');
  assert.equal(R.climbGain(49000, 60000).broke, 'THUNDERHEADS', 'the highest layer reached is the one named');
  assert.equal(R.climbGain(50000, 100).broke, '', 'already in the layer: nothing new');
  assert.equal(R.climbGain(100, -50).gain, 0);
});

test('climb: retained totals give net change without re-awarding a layer after eviction', () => {
  for (const [before, after, gain] of [[50000, 50200, 200], [50200, 50200, 0], [50900, 50200, -700], [50900, 49900, -1000]]) {
    const result = R.climbGain(before, 300, after);
    assert.equal(result.gain, gain);
    assert.equal(result.to.total, after);
    assert.equal(result.broke, '', 'a changed retained board does not invent a new layer');
  }
});

test('climb: a retained total that really reaches a new layer still earns it', () => {
  const result = R.climbGain(49000, 2000, 50000);
  assert.equal(result.gain, 1000, '2,000 scored, 1,000 retained net gain');
  assert.equal(result.to.total, 50000);
  assert.equal(result.broke, 'CLOUD DECK');
});

// ----- coming back -----
test('coming back: a flight is compared with the last one saved under the same initials', () => {
  const board = [
    flight('a', 'JET', 5000, 1000, { rt: 480 }),
    flight('b', 'KAT', 9000, 2000, { rt: 400 }),
    flight('c', 'JET', 4000, 3000, { rt: 470 }),
    flight('d', 'JET', 6240, 4000, { rt: 432 })
  ];
  assert.deepEqual(R.sinceLast(board, board[3]), { name: 'JET', flight: 3, score: 2240, flick: -38, best: true });
  assert.deepEqual(R.sinceLast(board, board[2]), { name: 'JET', flight: 2, score: -1000, flick: -10, best: false });
  assert.equal(R.sinceLast(board, board[0]), null, 'a first flight has nothing to compare');
  assert.equal(R.sinceLast(board, board[1]), null, 'other initials are not this pilot');
  assert.equal(R.sinceLast(board, null), null);
});

test('coming back: ??? is nobody, and a flight with no timed flick gives no flick reading', () => {
  const board = [flight('a', R.ANON, 5000, 1000, { rt: 480 }), flight('b', R.ANON, 7000, 2000, { rt: 400 })];
  assert.equal(R.sinceLast(board, board[1]), null);
  const untimed = [flight('a', 'JET', 5000, 1000, { rt: 0 }), flight('b', 'JET', 5000, 2000, { rt: 410 })];
  assert.deepEqual(R.sinceLast(untimed, untimed[1]), { name: 'JET', flight: 2, score: 0, flick: null, best: false });
});

test('coming back: the day reading counts initials with more than one flight, first flight to latest', () => {
  const board = [
    flight('a', 'JET', 5000, 1000, { rt: 480 }), flight('b', 'JET', 4000, 2000, { rt: 470 }), flight('c', 'JET', 6240, 3000, { rt: 440 }),
    flight('d', 'KAT', 9000, 1500, { rt: 0 }), flight('e', 'KAT', 8000, 2500, { rt: 400 }),
    flight('f', 'ACE', 3000, 1800, { rt: 500 }), flight('g', 'ACE', 3500, 2800, { rt: 520 }),
    flight('h', 'SOL', 12000, 2900, { rt: 390 }),
    flight('i', R.ANON, 100, 100, { rt: 600 }), flight('j', R.ANON, 9900, 200, { rt: 300 })
  ];
  assert.deepEqual(R.returning(board), { initials: 3, flights: 7, improved: 2, medianScore: 500, timed: 2, medianFlick: -10 });
  assert.deepEqual(R.returning([]), { initials: 0, flights: 0, improved: 0, medianScore: 0, timed: 0, medianFlick: 0 });
});
