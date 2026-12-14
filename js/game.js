import { Sfx } from './audio.js';
import { Store, Relay, today, live } from './store.js';
import * as A from './art.js';
import * as R from './rules.js';
import { BUILD } from './build.js';

const C = A.C;
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const params = new URLSearchParams(location.search);
const BOOTH = params.has('booth');
const SOAK = params.has('soak');
const CAPTURE = params.has('capture'); // frame-stepped mode used to record the demo video
const AUTOMATED = SOAK || CAPTURE || navigator.webdriver === true;
const CHALLENGE = Math.max(0, parseInt(params.get('beat') || '0', 10) || 0);
const RUN = SOAK && params.get('run') ? Math.max(5, +params.get('run')) : R.RUN_SECONDS;
if (SOAK) Store.ns = '.soak';
else if (CAPTURE) Store.ns = '.capture';
if (params.has('mute')) Sfx.muted = true; // staff: open a station with ?booth&mute to keep it silent

const PHASES = [
  { at: 0, name: 'FLICK', sub: 'One cloud at a time. Snap to it.' },
  { at: RUN / 3, name: 'TRACK', sub: 'Now they move. Stay on them.' },
  { at: RUN * 2 / 3, name: 'STORM', sub: 'Do NOT hit the storm clouds.' }
];
const IDLE_RESET = 20;   // booth: seconds a results screen waits before it resets for the next fan
const ENTRY_IDLE = 30;   // booth: seconds an untouched initials screen waits before it saves as ???
const IDLE_PLAY = 10;    // booth: a run with no input for this long is over
const NO_PILOT = 8;      // a run nobody has touched by this second goes straight back to the title
const LOCK = 0.6;        // seconds the initials and results screens ignore input after they appear
const ARM = 0.25;        // seconds a storm fades in; it cannot be hit before that
const STORM_BODY = 0.95; // a storm only counts when the click lands on its body

let W = 0, H = 0, DPR = 1, S = 1, NARROW = false;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  S = Math.min(W, H) / 800;
  NARROW = W < 560;
}
addEventListener('resize', resize);
resize();
const coarse = matchMedia('(pointer: coarse)').matches;
const TAP = coarse ? 'Tap' : 'Click';

let state = 'attract';
let g = null;
let parts = [], floats = [], rings = [];
let buttons = [];
let shake = 0, flash = 0, slow = 0, realT = 0, lastInput = 0, stateT = 0, frameNow = 0;
let banner = null;
let initials = [' ', ' ', ' '], slot = 0;
let lastEntry = null, toast = null;
let mouse = { x: -99, y: -99 };
let offlineState = window.isSecureContext ? 'offline cache loading' : 'relay needed to reload';

function setState(s) { state = s; stateT = 0; lastInput = realT; buttons = []; }
// The last frantic click of a run, or the second half of a double-click, must not land on a button
// of the screen that has only just appeared.
const locked = () => (state === 'entry' || state === 'results') && stateT < LOCK;

function newRun() {
  g = {
    t: 0, score: 0, combo: 0, maxCombo: 0, hits: 0, shots: 0, flick: [],
    targets: [], phase: -1, lastPos: { x: W / 2, y: H / 2 }, misses: 0, stormHits: 0,
    nextStorm: 0, comets: [RUN * 0.22, RUN * 0.5, RUN * 0.75, RUN * 0.9], seed: 0, lastTick: -1, liveAt: -1
  };
  parts = []; floats = []; rings = [];
}

const R0 = () => Math.max(coarse ? 34 : 26, 40 * S);
const mult = () => R.multFor(g.combo);

function spawnPos(r) {
  const top = 110, pad = r * 1.6;
  let best = null, bestD = -1;
  for (let i = 0; i < 24; i++) {
    const p = { x: pad + Math.random() * (W - pad * 2), y: top + pad + Math.random() * (H * 0.86 - top - pad * 2) };
    const d = Math.hypot(p.x - g.lastPos.x, p.y - g.lastPos.y);
    const clear = g.targets.every(o => Math.hypot(o.x - p.x, o.y - p.y) > (o.r + r) * 1.4);
    if (clear && d > Math.min(W, H) * 0.28) return p;
    if (clear && d > bestD) { best = p; bestD = d; }
  }
  return best || { x: W / 2, y: H / 2 };
}

function spawn(kind, opts = {}) {
  const r = (opts.r || 1) * R0();
  const p = spawnPos(r);
  const sp = (opts.speed || 0) * S;
  const a = Math.random() * Math.PI * 2;
  const life = opts.life || 1.5;
  g.targets.push({ kind, x: p.x, y: p.y, r, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, born: g.t, life, max: life, seed: g.seed++, hue: opts.hue || 0 });
}

const events = [];
function ev(type) { if (CAPTURE) events.push({ t: realT, type, combo: g ? g.combo : 0 }); }
function burst(x, y, color, n = 18, power = 1) {
  for (let i = 0; i < n && parts.length < 700; i++) {
    const a = Math.random() * Math.PI * 2, v = (120 + Math.random() * 380) * power * S;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.5, max: 1, size: (3 + Math.random() * 5) * S + 1, color });
  }
}
function float(x, y, txt, color, size = 34) { if (floats.length < 60) floats.push({ x, y, txt, color, size: size * Math.max(0.7, S), life: 0.9 }); }

// ----- input -----
// Reaction time runs from the frame a cloud is first drawn to the moment of the click, both on the
// browser's own clock, so slow motion and frame pacing cannot shorten it. The event's own timestamp
// is used when it is on that clock; otherwise the time the handler runs.
function inputStamp(e) {
  const now = performance.now();
  return e && e.timeStamp > 0 && Math.abs(now - e.timeStamp) < 250 ? e.timeStamp : now;
}
function wantFullscreen() {
  if (BOOTH && !AUTOMATED && document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
}

function onPointer(x, y, ts = performance.now()) {
  lastInput = realT;
  Sfx.init();
  if (state === 'play' && ts - g.startedAt >= (RUN + 2.4) * 1000) { endRun(); return; }
  if (locked()) return;
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { Sfx.click(); b.fn(); return; }
  }
  if (state === 'attract') startCountdown();
  else if (state === 'play') shoot(x, y, ts);
}
cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (e.pointerType === 'mouse') wantFullscreen();
  onPointer(e.clientX, e.clientY, inputStamp(e));
});
cv.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') wantFullscreen(); }); // touch may only go fullscreen on release
cv.addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
cv.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  lastInput = realT; Sfx.init();
  const k = e.key;
  if ((k === 'm' || k === 'M') && state !== 'entry') { if (!BOOTH) Sfx.setMuted(!Sfx.muted); return; }
  if (locked()) return;
  if (state === 'attract' && (k === ' ' || k === 'Enter')) { e.preventDefault(); startCountdown(); }
  else if (state === 'entry') entryKey(k);
  else if (state === 'results' && (k === ' ' || k === 'Enter')) { e.preventDefault(); startCountdown(); }
  else if (state === 'results' && k === 'Escape') toAttract();
});

// ----- initials -----
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function typeLetter(ch) { initials[slot] = ch; slot = Math.min(2, slot + 1); Sfx.click(); }
function eraseLetter() {
  if (initials[slot] !== ' ') initials[slot] = ' ';
  else if (slot > 0) { slot--; initials[slot] = ' '; }
  Sfx.click();
}
function entryKey(k) {
  if (/^[a-zA-Z0-9]$/.test(k)) typeLetter(k.toUpperCase());
  else if (k === 'Backspace' || k === 'Delete') eraseLetter();
  else if (k === 'ArrowLeft') slot = Math.max(0, slot - 1);
  else if (k === 'ArrowRight') slot = Math.min(2, slot + 1);
  else if (k === 'Enter') submitEntry();
}

function shoot(x, y, ts) {
  if (g.t < 0) return;
  g.shots++;
  const forgive = coarse ? 1.3 : 1.12;
  let hit = null;
  // Things you are meant to hit come first and get a forgiving radius ...
  for (let i = g.targets.length - 1; i >= 0 && !hit; i--) {
    const o = g.targets[i];
    if (o.kind !== 'storm' && Math.hypot(o.x - x, o.y - y) < o.r * forgive) hit = o;
  }
  // ... a storm only counts when the click is on its body and it has finished fading in.
  for (let i = g.targets.length - 1; i >= 0 && !hit; i--) {
    const o = g.targets[i];
    if (o.kind === 'storm' && g.t - o.born >= ARM && Math.hypot(o.x - x, o.y - y) < o.r * STORM_BODY) hit = o;
  }
  if (!hit) {
    g.combo = 0; Sfx.whiff(); ev('whiff');
    burst(x, y, 'rgba(255,255,255,0.6)', 5, 0.3);
    return;
  }
  g.targets.splice(g.targets.indexOf(hit), 1);
  if (hit.kind === 'storm') {
    g.stormHits++; g.combo = 0;
    g.score = Math.max(0, g.score - R.STORM_PENALTY);
    Sfx.zap(); ev('zap'); shake = 18; flash = 0.35;
    burst(x, y, C.violet, 26, 1.2); burst(x, y, C.gold, 10, 1.4);
    float(x, y, '-' + R.STORM_PENALTY + ' STORM!', C.red, 40);
    if (navigator.vibrate) navigator.vibrate(120);
    return;
  }
  g.hits++;
  const prevMult = mult();
  g.combo++; g.maxCombo = Math.max(g.maxCombo, g.combo);
  let pts;
  if (hit.kind === 'comet') {
    pts = R.cometPoints(g.combo);
    Sfx.comet(); ev('comet'); slow = 0.45; shake = 10;
    burst(x, y, C.gold, 40, 1.6); burst(x, y, C.pink, 20, 1.2);
    float(x, y - 10, '+' + pts + ' COMET!', C.gold, 46);
  } else {
    const rt = Math.max(0, Math.round(ts - (hit.shownAt === undefined ? ts : hit.shownAt)));
    if (g.phase === 0) g.flick.push(rt); // one cloud on screen: a true flick time
    pts = R.puffPoints(rt, g.combo);
    Sfx.pop(g.combo); ev('pop'); shake = Math.max(shake, 4);
    burst(x, y, hit.hue ? C.mint : C.cyan, 16); burst(x, y, '#ffffff', 8, 0.7);
    float(x, y - hit.r, '+' + pts, rt < 450 ? C.gold : C.white, rt < 450 ? 40 : 32);
    if (g.phase === 0 && rt < 450) float(x, y + hit.r * 0.4, rt + ' ms', C.mint, 22);
  }
  rings.push({ x, y, r: hit.r, life: 0.35, color: hit.kind === 'comet' ? C.gold : C.cyan });
  g.score += pts;
  g.lastPos = { x, y };
  if (mult() > prevMult) { Sfx.multUp(); ev('mult'); banner = { txt: 'x' + mult() + ' COMBO', sub: '', t: 0, dur: 0.9, small: true }; }
}

// ----- flow -----
function startCountdown() {
  if (BOOTH) { initials = [' ', ' ', ' ']; slot = 0; lastEntry = null; }
  slow = 0; shake = 0; flash = 0; banner = null;
  newRun(); g.startedAt = CAPTURE ? frameNow : performance.now();
  g.t = -2.4; setState('play'); Sfx.whoosh();
  if (!SOAK) Sfx.startMusic();
}
// Back to the title for the next fan: nothing of the last player stays behind.
function toAttract() {
  setState('attract'); Sfx.stopMusic(); g = null;
  slow = 0; shake = 0; flash = 0; banner = null;
  initials = [' ', ' ', ' ']; slot = 0; lastEntry = null;
  live({ off: true });
}

// A hidden play screen cannot be an active booth turn. Discard that unfinished run and stop the
// music; coming back always gives the next fan a fresh countdown instead of extra scoring time.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'play') {
    toAttract();
    toast = { txt: 'Flight interrupted. ' + TAP + ' to start a fresh run.', t: 4 };
  }
});

function endRun() {
  Sfx.stopMusic();
  g.targets = [];
  live({ end: true, score: g.score });
  if (g.hits === 0) { // nothing to put on the board
    toast = { txt: 'No clouds popped. ' + TAP + ' to try again.', t: 3 };
    toAttract();
    return;
  }
  Sfx.fanfare(); ev('fanfare');
  const flick = R.flickStats(g.flick);
  g.result = { score: g.score, acc: R.accuracy(g.hits, g.shots), rt: flick.median, bestRt: flick.fastest, combo: g.maxCombo, storms: g.stormHits, hits: g.hits, shots: g.shots };
  slot = initials.indexOf(' ') < 0 ? 0 : initials.indexOf(' '); // a returning player keeps the initials they typed
  setState('entry');
}
function submitEntry(name) {
  lastEntry = Store.add({ name: R.cleanName(name || initials.join('')), ...g.result });
  setState('results');
  if (Store.rankOf(lastEntry) === 1 && Store.countDay() > 1) { Sfx.comet(); burst(W / 2, H * 0.3, C.gold, 60, 2); }
}

// ----- update -----
function update(dt, elapsed = dt) {
  realT += elapsed; stateT += elapsed;
  if (slow > 0) { slow -= dt; dt *= 0.35; }
  shake *= Math.pow(0.002, dt); flash = Math.max(0, flash - dt);
  for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy = p.vy * 0.92 + 380 * S * dt; p.life -= dt; }
  parts = parts.filter(p => p.life > 0);
  for (const f of floats) { f.y -= 60 * dt; f.life -= dt; }
  floats = floats.filter(f => f.life > 0);
  for (const r of rings) r.life -= dt;
  rings = rings.filter(r => r.life > 0);
  if (banner) { banner.t += dt; if (banner.t > banner.dur) banner = null; }
  if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }

  if (state === 'play') updatePlay(dt);
  if (BOOTH && (state === 'results' || state === 'entry') && realT - lastInput > (state === 'entry' ? ENTRY_IDLE : IDLE_RESET)) {
    if (state === 'entry') submitEntry(R.ANON); // the fan played and walked off: the score stays, the name does not
    toAttract();
  }
}

function updatePlay(dt) {
  const before = g.t;
  g.t = (frameNow - g.startedAt) / 1000 - 2.4;
  if (realT - g.liveAt >= 0.2) { // the leaderboard screen follows the run as it happens
    g.liveAt = realT;
    live({ score: g.score, left: Math.max(0, RUN - Math.max(0, g.t)), run: RUN, phase: g.t < 0 ? -1 : Math.max(0, g.phase), combo: g.combo, mult: mult() });
  }
  if (before < 0) {
    const b = Math.ceil(-before), a = Math.ceil(-g.t);
    if (a !== b && b > 0) { Sfx.beep(a <= 0); ev(a <= 0 ? 'go' : 'beep'); }
    if (g.t < 0) return;
  }
  const ph = R.phaseAt(g.t, RUN);
  if (ph !== g.phase) {
    g.phase = ph; g.targets = g.targets.filter(o => o.kind !== 'puff' || ph === 0);
    banner = { txt: PHASES[ph].name, sub: PHASES[ph].sub, t: 0, dur: 1.6 };
    if (ph > 0) { Sfx.whoosh(); ev('whoosh'); }
  }
  // Nobody at the controls: an accidental tap must not hold the booth for a whole run.
  if (g.shots === 0 && g.t > NO_PILOT) {
    toast = { txt: 'No pilot on board. ' + TAP + ' to fly.', t: 3 };
    toAttract();
    return;
  }
  if (BOOTH && g.shots > 0 && realT - lastInput > IDLE_PLAY) { endRun(); return; }
  const left = RUN - g.t;
  if (left <= 5 && Math.ceil(left) !== g.lastTick) { g.lastTick = Math.ceil(left); if (left > 0) Sfx.tick(); }
  if (g.t >= RUN) { endRun(); return; }

  // move + expire
  for (const o of g.targets) {
    o.x += o.vx * dt; o.y += o.vy * dt;
    if (o.kind !== 'comet') {
      if (o.x < o.r || o.x > W - o.r) { o.vx *= -1; o.x = Math.max(o.r, Math.min(W - o.r, o.x)); }
      if (o.y < 100 + o.r || o.y > H * 0.9 - o.r) { o.vy *= -1; o.y = Math.max(100 + o.r, Math.min(H * 0.9 - o.r, o.y)); }
    }
    o.life -= dt;
  }
  const gone = o => o.life <= 0 || (o.kind === 'comet' && (o.x < -200 || o.x > W + 200));
  for (const o of g.targets.filter(gone)) {
    if (o.kind === 'comet') continue; // a bonus that got away costs nothing
    if (o.kind === 'storm') float(o.x, o.y, 'DODGED', C.mint, 20);
    else { g.combo = 0; g.misses++; Sfx.miss(); ev('miss'); burst(o.x, o.y, 'rgba(180,190,220,0.6)', 8, 0.4); float(o.x, o.y, 'MISS', '#9aa6c8', 24); }
  }
  g.targets = g.targets.filter(o => !gone(o));

  const puffs = g.targets.filter(o => o.kind === 'puff').length;
  if (ph === 0 && puffs < 1) spawn('puff', { life: 1.6 });
  if (ph === 1 && puffs < 2) spawn('puff', { life: 2.3, r: 0.85, speed: 150 + g.t * 2, hue: 1 });
  if (ph === 2) {
    if (puffs < 2) spawn('puff', { life: 2.0, r: 0.9, speed: 90 });
    if (g.t > g.nextStorm) { spawn('storm', { life: 1.7, speed: 40 }); g.nextStorm = g.t + 0.9 + Math.random() * 0.6; }
  }
  if (g.comets.length && g.t > g.comets[0]) {
    g.comets.shift();
    const fromLeft = Math.random() < 0.5, r = R0() * 0.8;
    const y = 160 + Math.random() * (H * 0.5);
    g.targets.push({ kind: 'comet', x: fromLeft ? -r : W + r, y, r, vx: (fromLeft ? 1 : -1) * Math.max(380, W * 0.42), vy: (Math.random() - 0.5) * 80, born: g.t, life: 6, max: 6, seed: g.seed++ });
  }
}

// ----- draw -----
function btn(label, x, y, w, h, fn, primary = false) {
  buttons.push({ x, y, w, h, fn, label });
  const hover = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
  ctx.save();
  A.roundRect(ctx, x, y, w, h, h * 0.3);
  const gr = ctx.createLinearGradient(x, y, x, y + h);
  if (primary) { gr.addColorStop(0, '#ffe36e'); gr.addColorStop(1, '#ff4fa8'); }
  else { gr.addColorStop(0, 'rgba(58,214,255,0.35)'); gr.addColorStop(1, 'rgba(58,80,255,0.25)'); }
  ctx.fillStyle = gr; ctx.shadowColor = primary ? C.pink : C.cyan; ctx.shadowBlur = hover ? 26 : 12; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke();
  ctx.restore();
  A.text(ctx, label, x + w / 2, y + h / 2 + 1, Math.min(h * 0.42, w / label.length * 1.5), primary ? '#1b0f3d' : C.white, 'center', null);
}

// Sound and fullscreen buttons. A booth has neither: fans cannot switch the booth's sound off for
// the next player (staff use ?mute), and a phone keeps its small screen clear during a run.
const cornerShown = () => !BOOTH && !(NARROW && state === 'play');
function cornerButtons() {
  if (!cornerShown()) return;
  const s = 44;
  btn(Sfx.muted ? 'SND OFF' : 'SND ON', W - s * 2.6 - 12, 12, s * 2.6, s, () => Sfx.setMuted(!Sfx.muted));
  if (!coarse && document.fullscreenEnabled) btn('FULL', W - s * 4.6 - 22, 12, s * 1.9, s, () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); });
}

function drawTargets() {
  for (const o of g.targets) {
    if (o.shownAt === undefined) o.shownAt = frameNow; // first frame this target is on screen
    const lf = o.life / o.max;
    const pop = Math.min(1, (g.t - o.born) / 0.12);
    const r = o.r * (0.6 + 0.4 * pop);
    if (o.kind === 'puff') A.puff(ctx, o.x, o.y, r, realT, lf, o.seed, o.hue);
    else if (o.kind === 'storm') {
      ctx.save(); ctx.globalAlpha = Math.min(1, (g.t - o.born) / ARM);
      A.storm(ctx, o.x, o.y, r, realT, o.seed);
      ctx.restore();
    } else A.comet(ctx, o.x, o.y, r, realT, o.vx, o.vy);
  }
}

function drawFx() {
  for (const r of rings) {
    const k = 1 - r.life / 0.35;
    ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = r.color; ctx.lineWidth = 6 * (1 - k) + 1;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r * (1 + k * 1.6), 0, 6.29); ctx.stroke(); ctx.restore();
  }
  for (const p of parts) { ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2)); ctx.fillStyle = p.color; ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
  ctx.globalAlpha = 1;
  for (const f of floats) { ctx.globalAlpha = Math.min(1, f.life * 2.5); A.text(ctx, f.txt, f.x, f.y, f.size, f.color, 'center', f.color); }
  ctx.globalAlpha = 1;
}

function drawTimer(bx, by, bw, bh, left) {
  ctx.save(); A.roundRect(ctx, bx, by, bw, bh, bh / 2); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
  const fr = left / RUN;
  if (fr > 0) { A.roundRect(ctx, bx, by, Math.max(bh, bw * fr), bh, bh / 2); ctx.fillStyle = left <= 5 ? C.red : left <= 15 ? C.gold : C.cyan; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14; ctx.fill(); }
  ctx.restore();
  for (let i = 1; i < 3; i++) { ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(bx + bw * (1 - PHASES[i].at / RUN) - 1, by - 3, 2, bh + 6); }
}

function drawHUD() {
  const left = Math.max(0, RUN - Math.max(0, g.t));
  const label = (g.phase >= 0 ? PHASES[g.phase].name : 'READY') + '  ' + left.toFixed(1) + 's';
  const m = mult(), mc = m >= 3 ? C.gold : m >= 2 ? C.pink : C.white;
  if (NARROW) {
    // Phone: the timer gets its own line, score and multiplier sit under it, nothing overlaps.
    drawTimer(12, 10, W - 24, 10, left);
    A.text(ctx, label, W / 2, 36, 13, left <= 5 ? C.red : C.white);
    A.text(ctx, g.score.toLocaleString('en-US'), 12, 62, 30, C.white, 'left', C.cyan);
    A.text(ctx, 'x' + m, W - 12, 62, 30, mc, 'right', m > 1 ? C.pink : null);
    A.text(ctx, g.combo + ' COMBO', W - 12, 86, 12, C.sky, 'right');
    return;
  }
  A.text(ctx, g.score.toLocaleString('en-US'), 22, 46, 44 * Math.max(0.75, S), C.white, 'left', C.cyan);
  A.text(ctx, 'SCORE', 24, 84, 15, C.sky, 'left');
  const bw = Math.min(W * 0.42, 460);
  drawTimer(W / 2 - bw / 2, 26, bw, 18, left);
  A.text(ctx, label, W / 2, 66, 18, left <= 5 ? C.red : C.white);
  const top = cornerShown() ? 58 : 0; // the multiplier moves down only when the sound button is above it
  A.text(ctx, 'x' + m, W - 24, 46 + top, 40 * Math.max(0.75, S), mc, 'right', m > 1 ? C.pink : null);
  A.text(ctx, g.combo + ' COMBO', W - 24, 82 + top, 15, C.sky, 'right');
}

function drawBanner() {
  if (!banner) return;
  const k = banner.t / banner.dur;
  const ease = k < 0.15 ? k / 0.15 : k > 0.8 ? (1 - k) / 0.2 : 1;
  const x = W / 2 + (1 - Math.min(1, k / 0.15)) * W * 0.4;
  ctx.globalAlpha = Math.max(0, ease);
  if (banner.small) A.text(ctx, banner.txt, W / 2, Math.max(H * 0.2, 124), 46 * Math.max(0.7, S), C.gold, 'center', C.pink);
  else {
    A.text(ctx, banner.txt, x, H * 0.42, 110 * Math.max(0.55, S), C.white, 'center', C.pink);
    A.text(ctx, banner.sub, x, H * 0.42 + 80 * Math.max(0.6, S), A.fit(ctx, banner.sub, 26 * Math.max(0.7, S), W - 24), C.gold);
  }
  ctx.globalAlpha = 1;
}

function drawBoard(x, y, w, rows, title) {
  A.text(ctx, title, x + w / 2, y, 20, C.gold);
  const list = Store.top(today(), rows);
  if (!list.length) { A.text(ctx, 'No flights yet today. Be the first.', x + w / 2, y + 40, A.fit(ctx, 'No flights yet today. Be the first.', 18, w, '700'), C.sky, 'center', null, '700'); return; }
  list.forEach((e, i) => {
    const yy = y + 36 + i * 32, me = lastEntry && e.id === lastEntry.id;
    if (me) { ctx.fillStyle = 'rgba(255,210,63,0.18)'; A.roundRect(ctx, x, yy - 14, w, 28, 8); ctx.fill(); }
    A.text(ctx, '#' + (i + 1), x + 8, yy, 18, i === 0 ? C.gold : C.sky, 'left');
    A.text(ctx, e.name, x + w * 0.24, yy, 20, C.white, 'left');
    A.text(ctx, e.score.toLocaleString('en-US'), x + w - 8, yy, 20, me ? C.gold : C.white, 'right');
  });
}

// Staff line on the booth title screen: which build this is and how the relay link is doing.
function drawStaffLine() {
  let line = 'build ' + BUILD, color = 'rgba(255,255,255,0.45)';
  line += '  /  ' + offlineState;
  if (Relay.expected) {
    line += Relay.on ? '  /  relay connected' : '  /  relay not answering';
    if (Relay.queued) line += '  /  ' + Relay.queued + ' waiting to upload';
    if (Relay.needsKey) { line += '  /  STATION KEY NEEDED'; color = C.gold; }
  }
  if (Store.persistent === false || Relay.queuePersistent === false) { line += '  /  STORAGE UNAVAILABLE: keep this window open'; color = C.gold; }
  ctx.save(); ctx.globalAlpha = 0.9;
  A.text(ctx, line, 12, H - 14, A.fit(ctx, line, 12, W - 24, '700'), color, 'left', null, '700');
  ctx.restore();
}

function drawAttract() {
  const s = Math.max(0.6, S);
  const crewY = NARROW ? H * 0.34 : H * 0.3;
  // floating demo crew
  A.puff(ctx, W * 0.18, crewY + Math.sin(realT) * 12, 46 * s, realT, undefined, 1);
  A.storm(ctx, W * 0.84, crewY - H * 0.02 + Math.sin(realT + 2) * 12, 42 * s, realT, 2);
  A.comet(ctx, ((realT * 0.25) % 1.4 - 0.2) * W, H * 0.12, 22 * s, realT, 1, 0.05);
  A.nim(ctx, W / 2, H * 0.62, 70 * s, realT, 'idle');
  const pulse = 1 + Math.sin(realT * 3) * 0.03;
  A.text(ctx, 'SKYFLICK', W / 2, H * 0.2, A.fit(ctx, 'SKYFLICK', 120 * s, W - 40) * pulse, C.white, 'center', C.pink);
  const tag = '45 SECONDS. THREE PHASES. ONE SCORE.';
  A.text(ctx, tag, W / 2, H * 0.2 + 72 * s, A.fit(ctx, tag, 22 * s, W - 24), C.gold);
  if (CHALLENGE) A.text(ctx, 'A friend scored ' + CHALLENGE.toLocaleString('en-US') + '. Beat it.', W / 2, H * 0.2 + 108 * s, 22 * s, C.mint);
  const blink = Math.sin(realT * 5) > -0.3;
  if (blink) A.text(ctx, coarse ? 'TAP TO FLY' : 'CLICK TO FLY', W / 2, H * 0.43, 48 * s, C.cyan, 'center', C.cyan);
  const tips = NARROW ? ['Pop the happy clouds fast.', 'Grab gold comets. Never touch a storm.'] : ['Pop the happy clouds fast. Grab gold comets. Never touch a storm.'];
  const tipSize = Math.max(14, 17 * s);
  tips.forEach((t, i) => A.text(ctx, t, W / 2, H * 0.43 + 46 * s + i * tipSize * 1.4, A.fit(ctx, t, tipSize, W - 24, '700'), C.white, 'center', null, '700'));
  const bw = Math.min(380, W - 40);
  drawBoard(W / 2 - bw / 2, H * 0.78, bw, Math.max(1, Math.min(3, Math.floor((H * 0.2 - 30) / 32))), "TODAY'S TOP PILOTS");
  cornerButtons();
  if (!BOOTH && W > 640) btn('LEADERBOARD SCREEN', 12, 12, 220, 44, () => window.open('board.html', 'skyflick-board'));
  if (BOOTH) drawStaffLine();
}

// Where everything on the initials screen goes. Stacked on tall screens; on a short, wide screen
// (a phone on its side) the score sits left and the keys right. Sizes shrink until it all fits.
function entryLayout() {
  const side = W > H * 1.5 && H < 560;
  const cols = !side && NARROW ? 7 : 9;
  const rows = Math.ceil((LETTERS.length + 1) / cols);
  const gap = 6;
  let u = Math.max(0.6, S), m = null;
  for (let pass = 0; pass < 4; pass++) {
    const room = side ? W * 0.5 - 24 : Math.min(W - 24, 660 * Math.max(u, 0.8));
    const cell = Math.max(26, Math.min(64 * Math.max(u, 0.8), (room + gap) / cols - gap));
    const gridW = cols * (cell + gap) - gap, gridH = rows * (cell + gap) - gap;
    const column = (46 + 86 + 30 + 8 + 28 + 62 + 14 + 60 + 22) * u; // heading, score, title, label, boxes, save, hint
    const total = side ? Math.max(column, gridH) : column + gridH + 14 * u;
    m = { u, side, cols, rows, gap, cell, gridW, gridH, column, total };
    if (total <= H - 16) break;
    u *= (H - 16) / total;
  }
  return m;
}

function drawEntry() {
  const r = g.result, L = entryLayout(), u = L.u;
  const cx = L.side ? W * 0.27 : W / 2;
  let y = L.side ? (H - L.column) / 2 : (H - L.total) / 2;
  const row = (h, draw) => { draw(y + h / 2); y += h; };

  row(46 * u, yy => A.text(ctx, 'FLIGHT COMPLETE', cx, yy, A.fit(ctx, 'FLIGHT COMPLETE', 40 * u, (L.side ? W * 0.5 : W) - 24), C.white, 'center', C.pink));
  row(86 * u, yy => A.text(ctx, r.score.toLocaleString('en-US'), cx, yy, 76 * u, C.gold, 'center', C.gold));
  row(30 * u, yy => A.text(ctx, R.titleFor(r.score).toUpperCase(), cx, yy, 22 * u, C.mint));
  y += 8 * u;
  row(28 * u, yy => A.text(ctx, 'ENTER YOUR INITIALS', cx, yy, 18 * u, C.sky));
  const box = 56 * u, bgap = 14 * u, bx0 = cx - (box * 3 + bgap * 2) / 2;
  for (let i = 0; i < 3; i++) {
    const x = bx0 + i * (box + bgap), yy = y + 3 * u;
    ctx.save(); A.roundRect(ctx, x, yy, box, box, 12 * u); ctx.fillStyle = 'rgba(10,10,40,0.7)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = i === slot ? C.gold : 'rgba(255,255,255,0.4)'; ctx.stroke(); ctx.restore();
    buttons.push({ x, y: yy, w: box, h: box, fn: () => { slot = i; }, label: 'SLOT ' + (i + 1) });
    if (initials[i] === ' ') A.text(ctx, '_', x + box / 2, yy + box * 0.5, 40 * u, i === slot ? C.gold : 'rgba(255,255,255,0.35)');
    else A.text(ctx, initials[i], x + box / 2, yy + box * 0.54, 42 * u, C.white, 'center', i === slot ? C.gold : null);
  }
  y += 62 * u + 14 * u;

  const keys = () => {
    const gx = (L.side ? W * 0.73 : W / 2) - L.gridW / 2, gy = L.side ? (H - L.gridH) / 2 : y;
    [...LETTERS, 'DEL'].forEach((k, i) => {
      const x = gx + (i % L.cols) * (L.cell + L.gap), yy = gy + Math.floor(i / L.cols) * (L.cell + L.gap);
      btn(k, x, yy, L.cell, L.cell, k === 'DEL' ? eraseLetter : () => typeLetter(k));
    });
    if (!L.side) y += L.gridH + 14 * u;
  };
  const save = () => {
    btn('SAVE SCORE', cx - 150 * u, y + 4 * u, 300 * u, 52 * u, () => submitEntry(), true);
    y += 60 * u;
    let hint = 'Type or ' + TAP.toLowerCase() + ' three initials';
    if (BOOTH) { const left = Math.ceil(ENTRY_IDLE - (realT - lastInput)); if (left <= 15) hint = 'Saving as ??? in ' + Math.max(0, left) + 's'; }
    A.text(ctx, hint, cx, y + 11 * u, 14 * u, C.sky, 'center', null, '700');
  };
  keys(); save();
  cornerButtons();
}

function drawResults() {
  const r = lastEntry, s = Math.max(0.6, S);
  const wide = W > 820 || (H < 500 && W > H * 1.3);
  const showBoard = wide && W >= 1000;
  const rank = Store.rankOf(r);
  A.nim(ctx, wide ? W * 0.14 : W * 0.5, wide ? H * 0.5 : H * 0.08, (wide ? 60 : 30) * s, realT, 'cheer');
  const cx = showBoard ? W * 0.42 : W / 2;
  const head = r.name + (rank ? '  #' + rank + ' ON THIS BOARD' : '  SCORE REMOVED');
  A.text(ctx, head, cx, H * (wide ? 0.13 : 0.18), A.fit(ctx, head, 40 * s, W - 24), rank === 1 ? C.gold : C.white, 'center', C.pink);
  A.text(ctx, r.score.toLocaleString('en-US'), cx, H * (wide ? 0.25 : 0.28), 86 * s, C.gold, 'center', C.gold);
  A.text(ctx, R.titleFor(r.score).toUpperCase(), cx, H * (wide ? 0.25 : 0.28) + 58 * s, 24 * s, C.mint);
  const stats = [
    ['ACCURACY', r.acc + '%'], ['FLICK TIME', r.rt ? r.rt + ' ms' : '-'], ['FASTEST FLICK', r.bestRt ? r.bestRt + ' ms' : '-'],
    ['BEST COMBO', String(r.combo)], ['TARGETS HIT', String(r.hits)], ['STORMS HIT', String(r.storms)]
  ];
  const per = wide ? 3 : 2, colW = wide ? Math.max(124, 150 * s) : 150, rowH = Math.max(52, 62 * s);
  const sy = H * (wide ? 0.43 : 0.42);
  stats.forEach(([k, v], i) => {
    const col = i % per, line = Math.floor(i / per);
    const x = cx + (col - (per - 1) / 2) * Math.min(colW, (W - 24) / per), yy = sy + line * rowH;
    A.text(ctx, v, x, yy, Math.max(20, 30 * s), C.white);
    A.text(ctx, k, x, yy + Math.max(20, 26 * s), 13 * s, C.sky);
  });
  const by = wide ? Math.max(H * 0.68, sy + 2 * rowH + 6) : Math.max(H * 0.68, sy + 3 * rowH - 6);
  const bw = Math.min(320 * s, W - 40);
  const savedHere = Store.persistent !== false;
  const actionW = savedHere ? bw : (bw - 12 * s) / 2;
  btn(BOOTH ? 'NEXT PILOT' : 'FLY AGAIN', cx - bw / 2, by, actionW, 62 * s, () => startCountdown(), true);
  if (!savedHere) btn('SAVE CSV', cx + 6 * s, by, actionW, 62 * s, saveLocalScores);
  if (!BOOTH) {
    const half = (bw - 12 * s) / 2;
    btn('SHARE CARD', cx - bw / 2, by + 74 * s, half, 50 * s, () => shareCard());
    btn('CHALLENGE', cx + 6 * s, by + 74 * s, half, 50 * s, () => copyChallenge());
  } else {
    const left = Math.max(0, Math.ceil(IDLE_RESET - (realT - lastInput)));
    A.text(ctx, 'Next pilot in ' + left + 's', cx, by + 96 * s, 18 * s, C.sky);
  }
  const boardY = Math.max(H * 0.16, cornerShown() ? 82 : 0);
  if (showBoard) drawBoard(W * 0.66, boardY, Math.min(320, W * 0.3), Math.max(3, Math.min(10, Math.floor((H * 0.94 - boardY - 36) / 32))), "TODAY'S TOP 10");
  let saved = savedHere ? 'Saved on this browser.' : 'Score in this window only. Ask staff before closing.';
  if (Relay.expected) {
    if (Relay.confirmed && Relay.confirmed(r.id)) saved = 'Confirmed by the booth board.';
    else if (Relay.needsKey) saved = 'Waiting for the booth board. Ask staff to check the station key.';
    else saved = savedHere ? 'Saved on this station. Waiting for the booth board.' : 'Waiting for the booth board. Keep this window open.';
  }
  if (!rank) saved = 'This score is no longer on the board.';
  A.text(ctx, saved, W / 2, H - 14, A.fit(ctx, saved, 12, W - 24, '700'), savedHere ? C.sky : C.gold, 'center', null, '700');
  cornerButtons();
}

function saveLocalScores() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([Store.csv(null)], { type: 'text/csv' }));
  a.download = 'skyflick-recovery-' + today() + '.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function copyChallenge() {
  const url = location.origin + location.pathname + '?beat=' + lastEntry.score;
  const done = () => { toast = { txt: 'Challenge link copied', t: 2 }; };
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => { toast = { txt: url, t: 4 }; });
  else toast = { txt: url, t: 4 };
}

function shareCard() {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1080;
  const x = c.getContext('2d'), r = lastEntry;
  A.sky(x, 1080, 1080, realT);
  A.nim(x, 540, 640, 110, realT, 'cheer');
  A.puff(x, 190, 560, 70, realT, undefined, 3);
  A.comet(x, 880, 520, 48, realT, -1, 0.1);
  A.text(x, 'SKYFLICK', 540, 150, 130, C.white, 'center', C.pink);
  A.text(x, r.score.toLocaleString('en-US'), 540, 320, 150, C.gold, 'center', C.gold);
  const rank = Store.rankOf(r);
  A.text(x, R.titleFor(r.score).toUpperCase() + (rank ? '  /  LOCAL #' + rank : ''), 540, 430, 40, C.mint);
  A.text(x, r.acc + '% ACCURACY   ' + (r.rt || '-') + ' MS FLICK   x' + r.combo + ' COMBO', 540, 900, 34, C.white);
  A.text(x, 'Think you can beat ' + r.name + '?', 540, 970, 30, C.sky);
  c.toBlob(b => {
    const f = new File([b], 'skyflick-' + r.score + '.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], title: 'SKYFLICK', text: 'I scored ' + r.score + ' in SKYFLICK' }).catch(() => {});
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast = { txt: 'Card saved', t: 2 }; }
  }, 'image/png');
}

function render() {
  buttons = [];
  ctx.save();
  if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  A.sky(ctx, W, H, realT, g && g.phase === 2 ? 1 : 0);
  if (state === 'play') {
    drawTargets(); drawFx(); drawHUD();
    if (g.t < 0) {
      const n = Math.ceil(-g.t), k = (-g.t) % 1;
      A.text(ctx, n > 0 ? String(n) : 'GO', W / 2, H * 0.45, (140 + k * 60) * Math.max(0.6, S), C.white, 'center', C.pink);
      A.text(ctx, 'Pop the happy clouds. Avoid storms.', W / 2, H * 0.62, A.fit(ctx, 'Pop the happy clouds. Avoid storms.', 22 * Math.max(0.7, S), W - 24), C.gold);
    }
    drawBanner();
    cornerButtons();
  } else {
    drawFx();
    if (state === 'attract') drawAttract();
    else if (state === 'entry') drawEntry();
    else if (state === 'results') drawResults();
  }
  ctx.restore();
  if (flash > 0) { ctx.fillStyle = 'rgba(255,59,92,' + (flash * 0.8).toFixed(2) + ')'; ctx.fillRect(0, 0, W, H); }
  if (toast) A.text(ctx, toast.txt, W / 2, H - 40, A.fit(ctx, toast.txt, 20, W - 24), C.white, 'center', C.cyan);
  if (SOAK) drawSoak();
  // custom crosshair for mouse users
  if (!coarse && state === 'play' && mouse.x > 0) {
    ctx.save(); ctx.strokeStyle = C.mint; ctx.lineWidth = 2; ctx.shadowColor = C.mint; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 12, 0, 6.29);
    ctx.moveTo(mouse.x - 20, mouse.y); ctx.lineTo(mouse.x - 6, mouse.y); ctx.moveTo(mouse.x + 6, mouse.y); ctx.lineTo(mouse.x + 20, mouse.y);
    ctx.moveTo(mouse.x, mouse.y - 20); ctx.lineTo(mouse.x, mouse.y - 6); ctx.moveTo(mouse.x, mouse.y + 6); ctx.lineTo(mouse.x, mouse.y + 20);
    ctx.stroke(); ctx.restore();
  }
}
cv.style.cursor = 'crosshair';

// ----- soak test: a bot plays run after run to prove the booth loop holds up -----
// With ?soak&booth the bot also does what real fans do at a booth: taps and walks away, leaves the
// initials screen untouched, double-clicks SAVE. Each of those has an expected outcome, and anything
// else is counted as a fault. ?soak&fill=2000 starts from a full day's leaderboard.
const soak = {
  flights: 0, saved: 0, walkaways: 0, abandons: 0, doubleClicks: 0, idleResets: 0,
  faults: 0, faultLog: [], errors: 0, frames: 0, frameMs: new Array(101).fill(0), longFrames: 0,
  maxEntities: 0, maxParts: 0, started: Date.now(), heapStart: 0, heapNow: 0, heapAfterGc: [], scores: [],
  next: 0, plan: 'play', prev: 'attract', before: 0, step: 0
};
if (SOAK) {
  window.__soak = soak;
  addEventListener('error', () => soak.errors++);
  addEventListener('unhandledrejection', () => soak.errors++);
  if (performance.memory) soak.heapStart = performance.memory.usedJSHeapSize;
  const fill = Math.min(2000, parseInt(params.get('fill') || '0', 10) || 0);
  const have = Store.all().length;
  if (fill > have) { // soak scores live in their own leaderboard, never mixed with real players
    const list = [...Store.all()], day = today(), t0 = Date.now() - fill * 1000;
    for (let i = have; i < fill; i++) list.push({ name: 'BOT', score: Math.floor(Math.random() * 60000), acc: 80, rt: 400, bestRt: 260, combo: 20, storms: 0, hits: 90, shots: 110, day, ts: t0 + i * 1000, id: 'fill' + i.toString(36) });
    Store._save(list);
  }
}
function soakHeap() { // one sample before every flight, after a forced collection when Chrome allows it
  if (typeof window.gc === 'function' && performance.memory) { window.gc(); soak.heapAfterGc.push(+(performance.memory.usedJSHeapSize / 1048576).toFixed(2)); }
}
// The newest score on the soak board. Counting scores would not do: a full board stays at 2,000.
function soakNewest() { return Store.all().reduce((a, b) => (!a || b.ts > a.ts ? b : a), null); }
// What the bot does with its next flight. Outside booth mode it simply plays.
function soakPlan() {
  if (!BOOTH) return 'play';
  const roll = Math.random();
  return roll < 0.1 ? 'walk' : roll < 0.2 ? 'abandon' : roll < 0.35 ? 'double' : roll < 0.45 ? 'idle' : 'play';
}
function fault(what) { soak.faults++; if (soak.faultLog.length < 20) soak.faultLog.push(what + ' (flight ' + soak.flights + ')'); }
function soakPress(label, fx = 0.5, fy = 0.5) {
  const b = buttons.find(k => k.label === label);
  if (!b) { fault('no ' + label + ' button'); return null; }
  const p = { x: b.x + b.w * fx, y: b.y + b.h * fy };
  onPointer(p.x, p.y);
  return p;
}
function soakStep(rawMs) {
  soak.frames++;
  soak.frameMs[Math.min(100, Math.round(rawMs))]++;
  if (rawMs > 33.4) soak.longFrames++;
  soak.maxEntities = Math.max(soak.maxEntities, g ? g.targets.length : 0);
  soak.maxParts = Math.max(soak.maxParts, parts.length);
  if (performance.memory) soak.heapNow = performance.memory.usedJSHeapSize;

  if (state !== soak.prev) { // check what each screen change should have done
    if (state === 'attract') {
      const newest = soakNewest(), added = !!newest && newest.id !== soak.before;
      if (soak.plan === 'walk') { soak.walkaways++; if (added) fault('an untouched run was saved'); }
      else if (soak.plan === 'abandon') { soak.abandons++; if (!added || newest.name !== R.ANON) fault('an abandoned initials screen did not save as ???'); }
      else if (soak.prev === 'results') soak.idleResets++;
      if (initials.join('').trim()) fault('initials carried over to the next fan');
      if (lastEntry) fault('last score carried over to the title');
    }
    if (soak.prev === 'entry' && state === 'results') { soak.saved++; soak.scores.push(lastEntry.score); }
    soak.prev = state; soak.step = 0;
  }
  if (realT < soak.next) return;
  if (state === 'attract') {
    soakHeap();
    soak.before = (soakNewest() || {}).id;
    soak.plan = soakPlan();
    soak.flights++;
    onPointer(W / 2, H * 0.43); soak.next = realT + 0.5;
  } else if (state === 'play' && g.t > 0) {
    if (soak.plan === 'walk') { soak.next = realT + 0.5; return; }
    const ok = g.targets.filter(o => o.kind !== 'storm' && g.t - o.born > 0.2);
    const roll = Math.random();
    if (roll < 0.04 && g.targets.some(o => o.kind === 'storm')) { const o = g.targets.find(o => o.kind === 'storm'); onPointer(o.x, o.y); }
    else if (ok.length && roll < 0.9) { const o = ok[0]; onPointer(o.x + (Math.random() - 0.5) * o.r * 0.6, o.y + (Math.random() - 0.5) * o.r * 0.6); }
    else onPointer(Math.random() * W, 120 + Math.random() * (H - 200));
    soak.next = realT + 0.12 + Math.random() * 0.25;
  } else if (state === 'entry') {
    if (soak.plan === 'abandon' || locked()) { soak.next = realT + 0.1; return; }
    if (soak.step === 0) { 'BOT'.split('').forEach(ch => soakPress(ch)); soak.step = 1; soak.next = realT + 0.2; return; }
    soak.spot = soakPress('SAVE SCORE', 0.2, 0.2);
    soak.next = realT + 0.15;
  } else if (state === 'results') {
    if (soak.plan === 'double' && soak.step === 0) { // second half of a double-click, 0.15 s later, same spot
      soak.step = 1; soak.doubleClicks++;
      if (soak.spot) onPointer(soak.spot.x, soak.spot.y);
      if (state !== 'results') fault('a double-click on SAVE skipped the results screen');
      soak.next = realT + 0.1; return;
    }
    if (soak.plan === 'idle' || locked()) { soak.next = realT + 0.2; return; } // 'idle': wait for the booth's own reset
    soakHeap();
    soakPress(BOOTH ? 'NEXT PILOT' : 'FLY AGAIN'); soak.flights++; soak.plan = soakPlan();
    soak.before = (soakNewest() || {}).id; soak.next = realT + 0.3;
  }
}
function soakPercentile(p) {
  let seen = 0; const want = soak.frames * p;
  for (let i = 0; i < soak.frameMs.length; i++) { seen += soak.frameMs[i]; if (seen >= want) return i; }
  return 100;
}
function drawSoak() {
  const secs = Math.max(1, (Date.now() - soak.started) / 1000);
  const lines = [
    'SOAK TEST  ' + (secs / 60).toFixed(1) + ' min',
    'flights ' + soak.flights + '  saved ' + soak.saved + '  walk-aways ' + soak.walkaways + '  abandoned ' + soak.abandons,
    'double-clicks ' + soak.doubleClicks + '  idle resets ' + soak.idleResets + '  board ' + Store.all().length,
    'fps ' + (soak.frames / secs).toFixed(0) + '  frame ms p50 ' + soakPercentile(0.5) + ' p95 ' + soakPercentile(0.95) + ' p99 ' + soakPercentile(0.99),
    'max targets ' + soak.maxEntities + '  max particles ' + soak.maxParts,
    'faults ' + soak.faults + '  errors ' + soak.errors
  ];
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(10, H - 152, 470, 142);
  lines.forEach((l, i) => A.text(ctx, l, 20, H - 137 + i * 22, 15, i ? C.white : C.gold, 'left', null, '700'));
}

// ----- main loop -----
let last = performance.now();
function frame(now) {
  if (CAPTURE) return;
  const rawMs = now - last; last = now;
  const elapsed = Math.max(0, rawMs / 1000);
  const dt = Math.min(elapsed, 0.05); // cap animation steps, never the run or idle clocks
  frameNow = now;
  try {
    update(dt, elapsed);
    if (SOAK) soakStep(rawMs);
    render();
  } catch (err) {
    // A booth game should never freeze: log, reset to the title screen and keep running.
    console.error(err); if (SOAK) soak.errors++;
    try { toAttract(); } catch (e) { /* ignore */ }
  }
  requestAnimationFrame(frame);
}
if (!CAPTURE) requestAnimationFrame(frame);
window.__skyflick = {
  get state() { return state; }, get g() { return g; }, get stateT() { return stateT; },
  get initials() { return initials.join(''); }, get lastEntry() { return lastEntry; },
  get buttons() { return buttons.map(b => ({ label: b.label, x: b.x, y: b.y, w: b.w, h: b.h })); },
  start: startCountdown, Store, Relay, BUILD
};

if (!SOAK && !CAPTURE) Relay.detect();
// Offline cache. Secure pages only (https, or localhost when the relay runs on the play machine).
if ('serviceWorker' in navigator && window.isSecureContext && !SOAK && !CAPTURE) {
  navigator.serviceWorker.register('sw.js?v=' + encodeURIComponent(BUILD), { type: 'module', updateViaCache: 'none' }).then(async reg => {
    const status = async () => {
      if (reg.waiting) { offlineState = 'update ready: close both windows online'; return; }
      if (!reg.active || reg.active.state !== 'activated') { offlineState = 'offline cache loading'; return; }
      try {
        const result = await new Promise(resolve => {
          const channel = new MessageChannel();
          const done = data => { clearTimeout(timer); channel.port1.close(); resolve(data); };
          const timer = setTimeout(() => done(null), 1500);
          channel.port1.onmessage = event => done(event.data);
          reg.active.postMessage({ type: 'skyflick-cache-status' }, [channel.port2]);
        });
        offlineState = result && result.build === BUILD && result.ready ? 'offline cache ready' : 'offline cache unavailable: reopen online';
      } catch (e) { offlineState = 'offline cache unavailable'; }
    };
    reg.addEventListener('updatefound', () => { if (reg.installing) reg.installing.addEventListener('statechange', status); });
    await navigator.serviceWorker.ready;
    await status();
  }).catch(() => { offlineState = 'offline cache unavailable'; });
} else if (SOAK || CAPTURE) offlineState = 'test mode';
else if (window.isSecureContext) offlineState = 'offline cache unavailable';

// ----- capture mode: a scripted player for recorded footage, stepped one frame at a time -----
// Scores it saves are named BOT unless ?name= says otherwise. Use real players' runs for anything
// that is shown as a real leaderboard.
if (CAPTURE) {
  const cap = { x: W * 0.5, y: H * 0.6, aim: null, wait: 0, name: (params.get('name') || 'BOT').toUpperCase().slice(0, 3), typed: 0, hold: 0, now: 0 };
  window.__events = events;
  window.__cap = cap;
  window.__step = (dt) => {
    cap.now += dt * 1000; frameNow = cap.now; // a stepped clock stands in for the browser's
    update(dt);
    if (state === 'play' && g && g.t > 0) {
      if (!cap.aim || !g.targets.includes(cap.aim)) {
        const ok = g.targets.filter(o => o.kind !== 'storm').sort((a, b) => (b.kind === 'comet') - (a.kind === 'comet') || a.born - b.born);
        cap.aim = ok[0] || null; cap.wait = 0.12 + Math.random() * 0.16;
      }
      if (cap.aim) {
        const o = cap.aim;
        cap.wait -= dt;
        if (cap.wait <= 0) {
          const k = 1 - Math.exp(-dt * (o.kind === 'comet' ? 22 : 15));
          cap.x += (o.x - cap.x) * k; cap.y += (o.y - cap.y) * k;
          if (Math.hypot(o.x - cap.x, o.y - cap.y) < o.r * 0.35) {
            if (Math.random() < 0.06) onPointer(cap.x + o.r * 1.6, cap.y + o.r * 1.2, cap.now); // the scripted player misses now and then
            else onPointer(cap.x, cap.y, cap.now);
            cap.aim = null;
          }
        }
      }
    } else if (state === 'entry') {
      cap.hold += dt;
      if (cap.hold > 0.9 && cap.typed < 3 && cap.hold > 0.9 + cap.typed * 0.45) { initials[cap.typed] = cap.name[cap.typed] || ' '; slot = Math.min(2, cap.typed + 1); cap.typed++; }
      if (cap.typed >= 3 && cap.hold > 3.0) { submitEntry(); cap.typed = 0; cap.hold = 0; }
    }
    mouse.x = cap.x; mouse.y = cap.y;
    render();
  };
  window.__go = () => { Sfx.init = () => {}; startCountdown(); };
}
