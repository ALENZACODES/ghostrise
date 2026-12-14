// A QR code drawn from scratch, like the rest of the art: byte mode, versions 1 to 10, error
// correction L or M. That is enough for a web address of up to 213 characters (M) or 271 (L).
// qrMatrix(text) returns rows of 0 and 1 (1 is a dark module), or null when the text is too long.

const TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];            // codewords in versions 1 to 10
const CHECK = { L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26] }; // per block
const BLOCKS = { L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4], M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5] };
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const LEVEL = { L: 1, M: 0 };

// Arithmetic in GF(256) with the QR polynomial x^8 + x^4 + x^3 + x^2 + 1.
const EXP = new Uint8Array(510), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x; LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
const times = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

// Reed-Solomon check bytes: the remainder of the data divided by a generator with `count` roots.
function checkBytes(data, count) {
  const gen = new Uint8Array(count);
  gen[count - 1] = 1;
  for (let i = 0, root = 1; i < count; i++) {
    for (let j = 0; j < count; j++) {
      gen[j] = times(gen[j], root);
      if (j + 1 < count) gen[j] ^= gen[j + 1];
    }
    root = times(root, 2);
  }
  const rest = new Uint8Array(count);
  for (const byte of data) {
    const factor = byte ^ rest[0];
    rest.copyWithin(0, 1);
    rest[count - 1] = 0;
    for (let j = 0; j < count; j++) rest[j] ^= times(gen[j], factor);
  }
  return rest;
}

// Data codewords a version holds at a level, and how many text bytes fit after the header.
export function qrCapacity(version, level = 'M') {
  const data = TOTAL[version - 1] - CHECK[level][version - 1] * BLOCKS[level][version - 1];
  return data - (version < 10 ? 2 : 3);
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r, c) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => (r * c) % 2 + (r * c) % 3 === 0,
  (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0
];

export function qrMatrix(text, level = 'M') {
  if (!CHECK[level]) return null;
  const bytes = Array.from(new TextEncoder().encode(String(text)));
  let version = 0;
  for (let v = 1; v <= TOTAL.length && !version; v++) if (bytes.length <= qrCapacity(v, level)) version = v;
  if (!version) return null;

  // ----- the message: mode, length, bytes, padding -----
  const blocks = BLOCKS[level][version - 1], checkLen = CHECK[level][version - 1], total = TOTAL[version - 1];
  const dataLen = total - checkLen * blocks;
  const bits = [];
  const put = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, dataLen * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    data.push(byte);
  }
  for (let pad = 0xec; data.length < dataLen; pad ^= 0xec ^ 0x11) data.push(pad);

  // ----- split into blocks, add check bytes, interleave -----
  const shortLen = Math.floor(total / blocks) - checkLen, longBlocks = total % blocks;
  const parts = [];
  for (let b = 0, at = 0; b < blocks; b++) {
    const chunk = data.slice(at, at + shortLen + (b >= blocks - longBlocks ? 1 : 0));
    at += chunk.length;
    parts.push({ chunk, check: checkBytes(chunk, checkLen) });
  }
  const stream = [];
  for (let i = 0; i <= shortLen; i++) for (const p of parts) if (i < p.chunk.length) stream.push(p.chunk[i]);
  for (let i = 0; i < checkLen; i++) for (const p of parts) stream.push(p.check[i]);

  // ----- fixed patterns -----
  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => new Array(size).fill(0));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (row, col, dark) => { grid[row][col] = dark ? 1 : 0; fixed[row][col] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [row, col] of [[3, 3], [3, size - 4], [size - 4, 3]]) {
    for (let dr = -4; dr <= 4; dr++) {
      for (let dc = -4; dc <= 4; dc++) {
        const r = row + dr, c = col + dc, ring = Math.max(Math.abs(dr), Math.abs(dc));
        if (r >= 0 && r < size && c >= 0 && c < size) set(r, c, ring !== 2 && ring !== 4);
      }
    }
  }
  const centres = ALIGN[version - 1], last = centres.length - 1;
  centres.forEach((row, i) => centres.forEach((col, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return; // a finder is there
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(row + dr, col + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
  }));
  function drawFormat(mask) {
    const info = (LEVEL[level] << 3) | mask;
    let rest = info;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const word = ((info << 10) | rest) ^ 0x5412;
    const bit = i => (word >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(i, 8, bit(i));
    set(7, 8, bit(6)); set(8, 8, bit(7)); set(8, 7, bit(8));
    for (let i = 9; i < 15; i++) set(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) set(8, size - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) set(size - 15 + i, 8, bit(i));
    set(size - 8, 8, 1); // always dark
  }
  drawFormat(0); // reserves the cells; the real mask is written once it is chosen
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const word = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const dark = (word >>> i) & 1, a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(b, a, dark); set(a, b, dark);
    }
  }

  // ----- data, in two-column strips from the bottom right, zigzagging up and down -----
  let n = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // the vertical timing line has no data
    for (let step = 0; step < size; step++) {
      for (let j = 0; j < 2; j++) {
        const col = right - j, up = ((right + 1) & 2) === 0, row = up ? size - 1 - step : step;
        if (fixed[row][col] || n >= stream.length * 8) continue;
        grid[row][col] = (stream[n >>> 3] >>> (7 - (n & 7))) & 1;
        n++;
      }
    }
  }

  // ----- mask: try all eight, keep the one a scanner will find easiest -----
  const flip = mask => {
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!fixed[r][c] && MASKS[mask](r, c)) grid[r][c] ^= 1;
  };
  function penalty() {
    let score = 0, dark = 0;
    for (let a = 0; a < size; a++) {
      for (const line of [grid[a], grid.map(row => row[a])]) {
        let run = 1;
        for (let b = 1; b <= size; b++) {
          if (b < size && line[b] === line[b - 1]) run++;
          else { if (run >= 5) score += run - 2; run = 1; }
        }
        const cells = line.join('');
        for (const lookalike of ['10111010000', '00001011101']) { // reads like a finder pattern
          for (let at = cells.indexOf(lookalike); at >= 0; at = cells.indexOf(lookalike, at + 1)) score += 40;
        }
      }
    }
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = grid[r][c];
        if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
      }
    }
    for (const row of grid) for (const v of row) dark += v;
    return score + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  }
  let best = 0, lowest = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    flip(mask); drawFormat(mask);
    const score = penalty();
    if (score < lowest) { lowest = score; best = mask; }
    flip(mask);
  }
  flip(best); drawFormat(best);
  return grid;
}
