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

test('flick stats: clicks faster than a reaction can be do not count as the fastest flick', () => {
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
  const java = readFileSync(new URL('../server/src/dev/skyflick/relay/Names.java', import.meta.url), 'utf8');
  const set = java.slice(java.indexOf('Set.of('), java.indexOf(');', java.indexOf('Set.of(')));
  const words = [...set.matchAll(/"([A-Z0-9]{3})"/g)].map(m => m[1]).sort();
  assert.deepEqual(words, [...R.BLOCKED].sort());
});

test('the relay and the game agree on how digits read as letters', () => {
  const java = readFileSync(new URL('../server/src/dev/skyflick/relay/Names.java', import.meta.url), 'utf8');
  const pairs = [...java.matchAll(/case '(\d)' -> '([A-Z])'/g)].map(m => m[1] + m[2]).sort();
  assert.deepEqual(pairs, ['0O', '1I', '3E', '4A', '5S', '7T', '8B']);
  assert.equal(R.canon('0134578'), 'OIEASTB');
  assert.equal(R.canon('269'), '269');
});
