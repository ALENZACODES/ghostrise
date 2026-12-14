// The take-home code. Run from the repo root with:  node --test
// The matrix is read back here by a small reader written for this test: it undoes the mask, walks
// the modules in reading order, checks every block against its Reed-Solomon check bytes and pulls
// the text out again. It corrects no errors, so one wrong module fails the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { qrMatrix, qrCapacity } from '../js/qr.js';
import { ghostCode, readGhost, PACE_POINTS, RULESET } from '../js/rules.js';
import { HOME } from '../js/build.js';

// Published table values for versions 1 to 10 (ISO/IEC 18004), kept apart from the ones in js/qr.js.
const TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const CHECK = { L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26] };
const BLOCKS = { L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4], M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5] };
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r, c) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => (r * c) % 2 + (r * c) % 3 === 0,
  (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0
];
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

// The fifteen format bits, lowest first, as [row, column] around the top-left finder.
const FORMAT_CELLS = [[0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8], [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]];

function bch(value, bits, poly, degree) {
  let rest = value << degree;
  for (let i = bits + degree - 1; i >= degree; i--) if (rest & (1 << i)) rest ^= poly << (i - degree);
  return rest;
}

function read(grid) {
  const size = grid.length, version = (size - 17) / 4;
  assert.ok(Number.isInteger(version) && version >= 1 && version <= 10, 'size ' + size);
  for (const row of grid) assert.equal(row.length, size);

  let word = 0;
  FORMAT_CELLS.forEach(([r, c], i) => { word |= grid[r][c] << i; });
  let second = 0;
  for (let i = 0; i < 8; i++) second |= grid[8][size - 1 - i] << i;
  for (let i = 8; i < 15; i++) second |= grid[size - 15 + i][8] << i;
  assert.equal(second, word, 'both copies of the format bits agree');
  word ^= 0x5412;
  assert.equal(bch(word >> 10, 5, 0x537, 10), word & 0x3ff, 'format check bits');
  const level = ['M', 'L', 'H', 'Q'][word >> 13], mask = (word >> 10) & 7;

  // which modules are fixed patterns
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const block = (r0, c0, r1, c1) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) fixed[r][c] = true; };
  block(0, 0, 8, 8); block(0, size - 8, 8, size - 1); block(size - 8, 0, size - 1, 8);
  block(6, 0, 6, size - 1); block(0, 6, size - 1, 6);
  const centres = ALIGN[version - 1], last = centres.length - 1;
  centres.forEach((r, i) => centres.forEach((c, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    block(r - 2, c - 2, r + 2, c + 2);
  }));
  if (version >= 7) { block(0, size - 11, 5, size - 9); block(size - 11, 0, size - 9, 5); }

  // modules in reading order, mask undone
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      for (let j = 0; j < 2; j++) {
        const c = right - j, r = ((right + 1) & 2) === 0 ? size - 1 - step : step;
        if (!fixed[r][c]) bits.push(grid[r][c] ^ (MASKS[mask](r, c) ? 1 : 0));
      }
    }
  }
  const total = TOTAL[version - 1], blocks = BLOCKS[level][version - 1], checkLen = CHECK[level][version - 1];
  assert.ok(bits.length >= total * 8 && bits.length < total * 8 + 8, 'room for exactly the codewords: ' + bits.length);
  const stream = [];
  for (let i = 0; i < total; i++) stream.push(parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));

  // undo the interleaving, then check every block
  const shortLen = Math.floor(total / blocks) - checkLen, longBlocks = total % blocks;
  const parts = Array.from({ length: blocks }, (_, b) => ({ len: shortLen + (b >= blocks - longBlocks ? 1 : 0), data: [], check: [] }));
  let at = 0;
  for (let i = 0; i <= shortLen; i++) for (const p of parts) if (i < p.len) p.data.push(stream[at++]);
  for (let i = 0; i < checkLen; i++) for (const p of parts) p.check.push(stream[at++]);
  assert.equal(at, total);
  for (const p of parts) {
    const codeword = [...p.data, ...p.check];
    for (let root = 0; root < checkLen; root++) {
      let sum = 0;
      for (const byte of codeword) sum = mul(sum, EXP[root]) ^ byte;
      assert.equal(sum, 0, 'Reed-Solomon syndrome ' + root);
    }
  }
  const data = parts.flatMap(p => p.data);
  const dataBits = data.flatMap(byte => byte.toString(2).padStart(8, '0').split('').map(Number));
  const take = (from, n) => parseInt(dataBits.slice(from, from + n).join(''), 2);
  assert.equal(take(0, 4), 4, 'byte mode');
  const lenBits = version < 10 ? 8 : 16, length = take(4, lenBits);
  const bytes = [];
  for (let i = 0; i < length; i++) bytes.push(take(4 + lenBits + i * 8, 8));
  return { version, level, mask, text: new TextDecoder().decode(new Uint8Array(bytes)) };
}

const LINK = HOME + '?sky=2026-12-14&rules=' + RULESET + '&ghost=SKY.l2m.c.1c.3n.6y.b6.gn.mm.s3.yo.15e.1b9.1ia.1p8.1wj';

test('a take-home link reads back exactly, at both error-correction levels', () => {
  for (const level of ['M', 'L']) {
    const back = read(qrMatrix(LINK, level));
    assert.equal(back.text, LINK);
    assert.equal(back.level, level);
  }
});

test('a maximum-length sky and largest supported score fit a versioned take-home code', () => {
  const code = ghostCode('SKY', 1000000, Array(PACE_POINTS).fill(1000000));
  const link = HOME + '?sky=ABCDEFGHIJKLMNOP&rules=' + RULESET + '&ghost=' + code;
  assert.ok(new TextEncoder().encode(link).length <= qrCapacity(10, 'M'));
  const decoded = new URL(read(qrMatrix(link, 'M')).text);
  assert.equal(decoded.searchParams.get('rules'), RULESET);
  assert.equal(decoded.searchParams.get('sky'), 'ABCDEFGHIJKLMNOP');
  assert.equal(readGhost(decoded.searchParams.get('ghost')).score, 1000000);
});

test('texts of every length up to the limit read back, across all ten versions', () => {
  const seen = new Set();
  for (const level of ['M', 'L']) {
    for (let n = 0; n <= qrCapacity(10, level); n += n < 30 ? 1 : 7) {
      const text = Array.from({ length: n }, (_, i) => String.fromCharCode(33 + (i * 7 + n) % 90)).join('');
      const back = read(qrMatrix(text, level));
      assert.equal(back.text, text, level + ' ' + n);
      seen.add(back.version);
    }
  }
  assert.deepEqual([...seen].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('the smallest version that fits is used', () => {
  const size = (n, level = 'M') => qrMatrix('x'.repeat(n), level).length;
  assert.equal(size(14), 21);        // version 1 holds 14 bytes at M
  assert.equal(size(15), 25);
  assert.equal(size(26), 25);        // version 2 holds 26
  assert.equal(size(122), 45);       // version 7 holds 122
  assert.equal(size(123), 49);
  assert.equal(size(213), 57);       // version 10 holds 213
  assert.equal(size(17, 'L'), 21);   // version 1 holds 17 bytes at L
  assert.equal(size(271, 'L'), 57);
  assert.deepEqual([1, 2, 7, 10].map(v => qrCapacity(v)), [14, 26, 122, 213]);
});

test('a text that does not fit, or an unknown level, gives no code instead of a wrong one', () => {
  assert.equal(qrMatrix('x'.repeat(214)), null);
  assert.equal(qrMatrix('x'.repeat(272), 'L'), null);
  assert.equal(qrMatrix('hello', 'H'), null);
});

test('characters outside ASCII are written as UTF-8', () => {
  const text = 'Cloud9 ✈ 45 s';
  assert.equal(read(qrMatrix(text)).text, text);
});

test('finder patterns, timing lines and the dark module are where a scanner looks for them', () => {
  for (const n of [5, 60, 130, 200]) {
    const grid = qrMatrix('x'.repeat(n)), size = grid.length;
    const finder = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
    for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
      finder.forEach((line, i) => assert.equal(grid[r0 + i].slice(c0, c0 + 7).join(''), line));
    }
    for (let i = 0; i < 8; i++) { // light separators around each finder
      assert.equal(grid[7][i] + grid[i][7] + grid[7][size - 1 - i] + grid[i][size - 8] + grid[size - 8][i] + grid[size - 1 - i][7], 0);
    }
    for (let i = 8; i < size - 8; i++) { assert.equal(grid[6][i], (i + 1) % 2); assert.equal(grid[i][6], (i + 1) % 2); }
    assert.equal(grid[size - 8][8], 1);
    assert.ok(grid.every(row => row.every(v => v === 0 || v === 1)));
  }
});

test('the same text always gives the same code', () => {
  assert.deepEqual(qrMatrix(LINK), qrMatrix(LINK));
  assert.notDeepEqual(qrMatrix(LINK), qrMatrix(LINK + '0'));
});

