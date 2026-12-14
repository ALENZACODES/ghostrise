// Game rules as pure functions: no canvas, no DOM, no storage.
// The game imports them and test/rules.test.mjs checks them with `node --test`.

export const RUN_SECONDS = 45;
// Change this when the playable course or scoring changes. Older runs remain in the archive.
export const RULESET = 'sky-v2';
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
// The same list lives in server/src/dev/ghostrise/relay/Names.java; a test keeps the two identical.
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

// ----- one sky for every pilot -----
// A sky label (today's date, unless staff or a challenge link name one) sets each phase's spawn
// sequence, storm schedule and comet routes. Targets still arrive as the pilot clears them.
// It is a shared course, not a claim that different devices or inputs produce equal difficulty.

export function cleanSky(raw) {
  return String(raw == null ? '' : raw).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
}

// FNV-1a over the text, then a small generator (mulberry32). Both recipes are in the public domain.
export function hash32(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SPOT_TRIES = 12;

// Candidate anchors and drift for one numbered cloud. The game includes the phase in `kind`,
// so clearing more FLICK clouds cannot change the TRACK or STORM sequence.
export function skySpot(sky, kind, n) {
  const next = seeded(hash32(sky + '|' + kind + '|' + n));
  const tries = [];
  for (let i = 0; i < SPOT_TRIES; i++) tries.push([next(), next()]);
  return { tries, angle: next() * Math.PI * 2 };
}

// Choose an anchor using only the previous planned anchor of this phase and kind. Never use
// the last click or moving targets here: those would give two pilots different spawn positions.
// Targets can cross later; the hit test gives a happy cloud priority over an overlapping storm.
export function skyPosition(spot, width, height, radius, previous = null) {
  const top = 110, pad = radius * 1.6;
  const from = previous || { x: width / 2, y: height / 2 };
  let best = null, bestD = -1;
  for (const [u, v] of spot.tries) {
    const p = { x: pad + u * Math.max(0, width - pad * 2), y: top + pad + v * Math.max(0, height * 0.86 - top - pad * 2) };
    const d = Math.hypot(p.x - from.x, p.y - from.y);
    if (d > Math.min(width, height) * 0.28) return p;
    if (d > bestD) { best = p; bestD = d; }
  }
  return best || { x: width / 2, y: height / 2 };
}

// Seconds at which storms arrive: the first as STORM begins, then one every 0.9 to 1.5 seconds.
export function skyStorms(sky, run = RUN_SECONDS) {
  const next = seeded(hash32(sky + '|storm-times'));
  const times = [];
  for (let t = run * 2 / 3; t < run; t += 0.9 + next() * 0.6) times.push(t);
  return times;
}

// The n-th comet: the side it enters from, its height (0 top to 1 bottom of its band) and drift.
export function skyComet(sky, n) {
  const next = seeded(hash32(sky + '|comet|' + n));
  return { fromLeft: next() < 0.5, height: next(), drift: next() - 0.5 };
}

// ----- pace: a run as fifteen score samples -----
// Every saved flight keeps its score at each fifteenth of the run. A later pilot races those
// samples as a ghost. The samples travel as text because a score record holds only flat values
// (the relay's parser accepts strings and numbers, not lists).
export const PACE_POINTS = 15;
const PACE_TEXT = new RegExp('^[0-9a-z]{1,4}(\\.[0-9a-z]{1,4}){' + (PACE_POINTS - 1) + '}$');
const MAX_SCORE = 1000000;

// Fill a run that ended early with its final score, and end exactly on that score.
export function closePace(samples, final) {
  const pace = samples.slice(0, PACE_POINTS);
  while (pace.length < PACE_POINTS) pace.push(final);
  pace[PACE_POINTS - 1] = final;
  return pace;
}

export function packPace(pace) {
  return pace.map(v => Math.max(0, Math.round(v)).toString(36)).join('.');
}

export function isPace(text) {
  return typeof text === 'string' && PACE_TEXT.test(text);
}

export function unpackPace(text) {
  return isPace(text) ? text.split('.').map(v => Math.min(MAX_SCORE, parseInt(v, 36))) : null;
}

// Score of a pace at second `t`, with straight lines between samples.
export function paceAt(pace, t, run = RUN_SECONDS) {
  if (!pace.length || t <= 0) return 0;
  const pos = t * pace.length / run, i = Math.floor(pos);
  if (i >= pace.length) return pace[pace.length - 1];
  const before = i > 0 ? pace[i - 1] : 0;
  return before + (pace[i] - before) * (pos - i);
}

// Share of its final score that a steady flight holds at each sample: a pilot who pops a cloud
// every 0.75 seconds at 500 ms and takes all four comets, scored by the rules above. It stands in
// for a flight that arrived without samples (an older build or a challenge link carrying only
// a score). It is a model, not a recorded run.
export const STEADY = steadyShape();
function steadyShape() {
  const comets = [0.22, 0.5, 0.75, 0.9].map(part => part * RUN_SECONDS);
  const totals = [];
  let score = 0, combo = 0, comet = 0, t = 0.75;
  for (let i = 1; i <= PACE_POINTS; i++) {
    for (; t <= i * RUN_SECONDS / PACE_POINTS; t += 0.75) {
      while (comet < comets.length && comets[comet] <= t) { combo++; score += cometPoints(combo); comet++; }
      combo++; score += puffPoints(500, combo);
    }
    totals.push(score);
  }
  return totals.map(v => v / score);
}

export function modelPace(score) {
  return STEADY.map(share => Math.round(share * score));
}

// A board entry as a ghost. Samples are used only when they end on the entry's own score.
export function ghostOf(entry) {
  const pace = unpackPace(entry.pace);
  const recorded = !!pace && pace[PACE_POINTS - 1] === entry.score;
  return { name: entry.name, score: entry.score, pace: recorded ? pace : modelPace(entry.score), recorded };
}

// On an empty board the host sets a pace, so a first flight still has someone to race. Nim is
// never written to a leaderboard. The target is the Jet Stream title threshold.
export const NIM_PAR = TITLES[1][0];
export function houseGhost() {
  return { name: 'NIM', score: NIM_PAR, pace: modelPace(NIM_PAR), recorded: false, house: true };
}

// Where a live score stands among the captured ghosts at second `t`. Ties stay behind the
// earlier ghost. The final place matches the board only while that saved field is unchanged;
// a house or linked ghost race is its own contest, and later saves can move the board rank.
export function raceAt(ghosts, t, score, run = RUN_SECONDS) {
  let place = 1, chase = null, chaseAt = Infinity, behind = null, behindAt = -1;
  for (const ghost of ghosts) {
    const at = paceAt(ghost.pace, t, run);
    if (at >= score) {
      place++;
      if (at < chaseAt) { chase = ghost; chaseAt = at; }
    } else if (at > behindAt) { behind = ghost; behindAt = at; }
  }
  return {
    place, of: ghosts.length + 1,
    chase, gap: chase ? Math.round(chaseAt - score) : 0,
    behind, lead: behind ? Math.round(score - behindAt) : 0
  };
}

// ----- flight report: one reading for each phase -----
// Pips are the game's own five-step scale. The cut-offs are design choices, like the title
// thresholds: they describe this run on this device and are not a measured skill standard.
export const FLICK_STEPS = [700, 550, 450, 350]; // median ms at or under each: 2, 3, 4, 5 pips
export const TRACK_STEPS = [55, 70, 80, 90];     // % of TRACK shots that landed, at or over each

export function flickPips(medianMs) {
  return medianMs > 0 ? 1 + FLICK_STEPS.filter(ms => medianMs <= ms).length : 0;
}

export function trackPips(hits, shots) {
  if (!shots) return 0;
  const landed = accuracy(hits, shots);
  return 1 + TRACK_STEPS.filter(pct => landed >= pct).length;
}

// No storm hit is a clean phase, but only after enough pops to show the pilot kept flying.
export function stormPips(stormHits, pops, shots) {
  if (!shots) return 0;
  const pips = stormHits === 0 ? 5 : stormHits === 1 ? 3 : stormHits === 2 ? 2 : 1;
  return pops < 4 ? Math.min(pips, 3) : pips;
}

// One tip: the weakest phase the pilot actually flew.
export function flightTip(flick, track, storm, combo) {
  const flown = [['storm', storm], ['track', track], ['flick', flick]].filter(([, pips]) => pips > 0);
  if (!flown.length) return 'Pop a happy cloud to start your flight report.';
  flown.sort((a, b) => a[1] - b[1]);
  const [weakest, pips] = flown[0];
  if (pips >= 4) {
    return combo < 30 ? 'Clean flight. Now hold the combo: x4 arrives at 30 pops in a row.'
      : 'Clean flight with a full multiplier. Shave your flick time next.';
  }
  if (weakest === 'storm') return 'Storm tip: look for the bolt before you click. A storm costs 300 points and your combo.';
  if (weakest === 'track') return 'Track tip: ride along with a moving cloud for a beat, then click.';
  return 'Flick tip: move first and click as you arrive. Steady beats frantic.';
}

// `track` and `storm` are { hits, shots, entered } for their phase; `storm` also has stormHits
// and dodged. Entering a phase with no shots is different from ending before it begins.
export function flightReport({ flickMs, track, storm, combo }) {
  const flick = flickPips(flickMs);
  const tracked = trackPips(track.hits, track.shots);
  const stormy = stormPips(storm.stormHits, storm.hits, storm.shots);
  const trackEntered = track.entered ?? track.shots > 0;
  const stormEntered = storm.entered ?? (storm.shots > 0 || storm.dodged > 0 || storm.stormHits > 0);
  return {
    flick: { pips: flick, line: flickMs > 0 ? flickMs + ' ms median' : 'no timed flicks' },
    track: { pips: tracked, line: track.shots ? accuracy(track.hits, track.shots) + '% of shots landed' : trackEntered ? 'no shots taken' : 'phase not flown' },
    storm: {
      pips: stormy,
      line: storm.shots ? storm.stormHits + (storm.stormHits === 1 ? ' storm hit, ' : ' storms hit, ') + storm.dodged + ' dodged' : stormEntered ? storm.dodged + ' dodged; no shots' : 'phase not flown'
    },
    tip: flightTip(flick, tracked, stormy, combo)
  };
}

// ----- take-home ghost -----
// A finished run as a short code for a link: initials, score and pace in base 36, pace in tens of
// points. It carries nothing else about the player.
export function ghostCode(name, score, pace) {
  const tag = name === ANON ? '' : name;
  return [tag, score.toString(36), ...pace.slice(0, PACE_POINTS - 1).map(v => Math.round(Math.max(0, v) / 10).toString(36))].join('.');
}

export function readGhost(code) {
  if (typeof code !== 'string' || code.length > 100) return null;
  const parts = code.split('.');
  if (parts.length !== PACE_POINTS + 1 || !/^[A-Za-z0-9]{0,3}$/.test(parts[0])) return null;
  if (!parts.slice(1).every(part => /^[0-9a-z]{1,4}$/.test(part))) return null;
  const score = parseInt(parts[1], 36);
  if (score > MAX_SCORE) return null;
  const pace = parts.slice(2).map(part => Math.min(MAX_SCORE, parseInt(part, 36) * 10));
  return { name: cleanName(parts[0]), score, pace: [...pace, score], recorded: true, linked: true };
}

// The older challenge link carried only a score (and the board's warm-up code still does, to keep
// the code easy to scan from a distance). Its ghost flies the steady pace to that score.
export function friendGhost(rawScore, rawName) {
  const score = Math.min(MAX_SCORE, Math.max(0, parseInt(rawScore || '0', 10) || 0));
  if (!score) return null;
  const name = cleanName(rawName);
  return { name: name === ANON ? 'FRIEND' : name, score, pace: modelPace(score), recorded: false, linked: true, unnamed: name === ANON };
}

// ----- the climb: every saved flight lifts the booth -----
// A day's saved flights on one sky and rules add up to one altitude, shown on the second screen
// and on a booth station. Layers sit at CLIMB_STEP and at every doubling after it: the first comes
// within a handful of flights, each one takes as long as all the earlier ones together, and there
// is always another above. The step and the names are design choices, like the title thresholds.
export const CLIMB_STEP = 50000;
export const CLIMB_LAYERS = ['CLOUD DECK', 'THUNDERHEADS', 'STRATOSPHERE', 'AURORA', 'LOW ORBIT', 'MOON'];

// Altitude at which layer `n` is reached. Layer 0 is the runway.
export function climbFloor(n) {
  return n > 0 ? CLIMB_STEP * 2 ** (n - 1) : 0;
}

export function climbName(n) {
  return n <= 0 ? 'RUNWAY' : n <= CLIMB_LAYERS.length ? CLIMB_LAYERS[n - 1] : 'DEEP SKY ' + (n - CLIMB_LAYERS.length);
}

// Where an altitude stands: its layer, the next one and the share of the way there.
export function climbAt(total) {
  const altitude = Math.max(0, Math.round(total) || 0);
  let layer = 0;
  while (altitude >= climbFloor(layer + 1)) layer++;
  const floor = climbFloor(layer), next = climbFloor(layer + 1);
  return {
    total: altitude, layer, name: climbName(layer), floor, next, nextName: climbName(layer + 1),
    toNext: next - altitude, part: (altitude - floor) / (next - floor)
  };
}

const byTime = (a, b) => a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// The day's climb from its flights, oldest first: the altitude, and the flight that carried the
// booth into each layer. It is worked out from the scores themselves and stored nowhere, so a
// score that staff remove takes its lift with it.
export function climbOf(flights) {
  let total = 0, layer = 0;
  const breakers = [];
  for (const e of [...flights].sort(byTime)) {
    total += e.score;
    while (total >= climbFloor(layer + 1)) {
      layer++;
      breakers.push({ layer, name: climbName(layer), pilot: e.name, ts: e.ts, id: e.id });
    }
  }
  return { ...climbAt(total), flights: flights.length, breakers };
}

// What one more flight does to a climb: its net change and any newly reached layer. The caller
// can supply the retained total after saving, since a full store may have dropped an older flight.
export function climbGain(before, score, after) {
  const from = climbAt(before), to = climbAt(after === undefined ? from.total + Math.max(0, Math.round(score) || 0) : after);
  return { gain: to.total - from.total, to, broke: to.layer > from.layer ? to.name : '' };
}

// ----- coming back: the same initials on the same board -----
// Initials are all the game knows about a pilot, and two fans can share them. So these readings
// are worded "as JET" on screen and reported as counts of initials, never as counts of people.

// This flight against the last one saved under the same initials, or null for a first flight.
export function sinceLast(flights, entry) {
  if (!entry || entry.name === ANON) return null;
  const earlier = flights.filter(e => e.name === entry.name && e.id !== entry.id && byTime(e, entry) < 0);
  if (!earlier.length) return null;
  const last = earlier.reduce((a, b) => (byTime(a, b) < 0 ? b : a));
  return {
    name: entry.name, flight: earlier.length + 1, score: entry.score - last.score,
    flick: entry.rt > 0 && last.rt > 0 ? entry.rt - last.rt : null,
    best: earlier.every(e => e.score < entry.score)
  };
}

// Initials with more than one flight: how the latest flight compares with the first one.
export function returning(flights) {
  const byName = new Map();
  for (const e of [...flights].sort(byTime)) {
    if (e.name === ANON) continue;
    if (!byName.has(e.name)) byName.set(e.name, []);
    byName.get(e.name).push(e);
  }
  const back = [...byName.values()].filter(list => list.length > 1);
  const change = back.map(list => list[list.length - 1].score - list[0].score);
  const flick = back.filter(list => list[0].rt > 0 && list[list.length - 1].rt > 0).map(list => list[list.length - 1].rt - list[0].rt);
  return {
    initials: back.length, flights: back.reduce((sum, list) => sum + list.length, 0),
    improved: change.filter(v => v > 0).length, medianScore: median(change),
    timed: flick.length, medianFlick: median(flick)
  };
}
