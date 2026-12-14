// Game rules as pure functions: no canvas, no DOM, no storage.
// The game imports them and test/rules.test.mjs checks them with `node --test`.

export const RUN_SECONDS = 45;
export const STORM_PENALTY = 300;
export const COMET_POINTS = 500;
export const ANON = '???';

// Display filter for very short samples, including anticipatory clicks. These hits still score.
// This is a game policy, not a measured limit on human reaction time.
export const REACTION_FLOOR_MS = 120;

export const TITLES = [
  [0, 'Cloud Hopper'], [8000, 'Jet Stream'], [16000, 'Thunder Flick'], [26000, 'Sky Captain'], [38000, 'Stratos Legend']
];

// Every 5 hits in a row add 0.5 to the multiplier, up to x4.
export function multFor(combo) {
  return Math.min(4, 1 + Math.floor(Math.max(0, combo) / 5) * 0.5);
}

// 1 at 200 ms or faster, 0 at 1100 ms or slower, straight line between.
export function speedFor(rtMs) {
  return Math.max(0, Math.min(1, 1 - (rtMs - 200) / 900));
}

// Points for a cloud. `combo` is the combo count including this hit.
export function puffPoints(rtMs, combo) {
  return Math.round((60 + 240 * speedFor(rtMs)) * multFor(combo));
}

export function cometPoints(combo) {
  return Math.round(COMET_POINTS * multFor(combo));
}

export function titleFor(score) {
  let title = TITLES[0][1];
  for (const [min, name] of TITLES) if (score >= min) title = name;
  return title;
}

// 0 = FLICK, 1 = TRACK, 2 = STORM.
export function phaseAt(t, run = RUN_SECONDS) {
  return t >= run * 2 / 3 ? 2 : t >= run / 3 ? 1 : 0;
}

export function accuracy(hits, shots) {
  return shots > 0 ? Math.round(hits / shots * 100) : 0;
}

export function median(list) {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return Math.round(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
}

// Flick time covers the FLICK phase only: browser time from the first drawn cloud frame to input.
// It includes aiming and input/display timing; it is not a laboratory reaction-time measurement.
export function flickStats(rts, floor = REACTION_FLOOR_MS) {
  const real = rts.filter(v => v >= floor);
  return { median: median(real), fastest: real.length ? Math.min(...real) : 0 };
}

// ----- initials -----
// Three characters go on a public screen, so the usual three-letter trouble is turned into "???".
// The same list lives in server/src/dev/skyflick/relay/Names.java; a test keeps the two identical.
export const BLOCKED = [
  'ASS', 'BCH', 'CNT', 'COC', 'COK', 'CUK', 'CUM', 'DCK', 'DIC', 'DIK', 'DTF', 'DYK', 'FAG', 'FAP', 'FCK', 'FGT',
  'FKU', 'FUC', 'FUK', 'FUQ', 'FUX', 'GOK', 'GUK', 'HOE', 'HOR', 'JAP', 'JIZ', 'KIK', 'KKK', 'KNT', 'KYK', 'KYS',
  'NAZ', 'NGA', 'NGR', 'NIG', 'NZI', 'PDO', 'PIS', 'PNS', 'PRN', 'RPE', 'SEX', 'SHT', 'SLT', 'SPC', 'SPK', 'SUC',
  'SUK', 'TIT', 'TWT', 'VAG', 'VAJ', 'WNK', 'WOP', 'WTF'
];
const BLOCKED_SET = new Set(BLOCKED);
const LOOKALIKE = { 0: 'O', 1: 'I', 3: 'E', 4: 'A', 5: 'S', 7: 'T', 8: 'B' };

// "A55" reads as "ASS" on a big screen, so digits are compared as the letters they look like.
export function canon(name) {
  return name.replace(/[0134578]/g, d => LOOKALIKE[d]);
}

// Upper case, letters and digits only, at most three. Nothing left, or a blocked word: "???".
export function cleanName(raw) {
  const name = String(raw == null ? '' : raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  if (!name) return ANON;
  return BLOCKED_SET.has(canon(name)) ? ANON : name;
}
