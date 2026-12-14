import { Sfx } from './audio.js';
import { Store, Relay, today } from './store.js';
import * as A from './art.js';

const C = A.C;
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const params = new URLSearchParams(location.search);
const BOOTH = params.has('booth');
const SOAK = params.has('soak');
const CAPTURE = params.has('capture'); // frame-stepped mode used to record the demo video
const CHALLENGE = Math.max(0, parseInt(params.get('beat') || '0', 10) || 0);
const RUN = SOAK && params.get('run') ? Math.max(5, +params.get('run')) : 45;
if (SOAK) Store.ns = '.soak';

const PHASES = [
  { at: 0, name: 'FLICK', sub: 'One cloud at a time. Snap to it.' },
  { at: RUN / 3, name: 'TRACK', sub: 'Now they move. Stay on them.' },
  { at: RUN * 2 / 3, name: 'STORM', sub: 'Do NOT hit the storm clouds.' }
];
const TITLES = [
  [0, 'Cloud Hopper'], [8000, 'Jet Stream'], [16000, 'Thunder Flick'], [26000, 'Sky Captain'], [38000, 'Stratos Legend']
];
const IDLE_RESET = 20; // seconds a finished screen waits before resetting for the next fan

let W = 0, H = 0, DPR = 1, S = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  S = Math.min(W, H) / 800;
}
addEventListener('resize', resize);
resize();
const coarse = matchMedia('(pointer: coarse)').matches;

let state = 'attract';
let g = null;
let parts = [], floats = [], rings = [];
let buttons = [];
let shake = 0, flash = 0, slow = 0, realT = 0, lastInput = 0, stateT = 0;
let banner = null;
let initials = ['A', 'A', 'A'], slot = 0;
let lastEntry = null, toast = null;
let mouse = { x: -99, y: -99 };

function setState(s) { state = s; stateT = 0; lastInput = realT; buttons = []; }

function newRun() {
  g = {
    t: 0, score: 0, combo: 0, maxCombo: 0, hits: 0, shots: 0, rts: [], best: 0,
    targets: [], phase: -1, lastPos: { x: W / 2, y: H / 2 }, misses: 0, stormHits: 0,
    nextStorm: 0, comets: [RUN * 0.22, RUN * 0.5, RUN * 0.75, RUN * 0.9], seed: 0, lastTick: -1
  };
  parts = []; floats = []; rings = [];
}

const R0 = () => Math.max(coarse ? 34 : 26, 40 * S);
const mult = () => Math.min(4, 1 + Math.floor(g.combo / 5) * 0.5);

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
function onPointer(x, y) {
  lastInput = realT;
  Sfx.init();
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { Sfx.click(); b.fn(); return; }
  }
  if (state === 'attract') startCountdown();
  else if (state === 'play') shoot(x, y);
}
cv.addEventListener('pointerdown', e => { e.preventDefault(); onPointer(e.clientX, e.clientY); });
cv.addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
cv.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  lastInput = realT; Sfx.init();
  const k = e.key;
  if (k === 'm' || k === 'M') { if (state !== 'entry') { Sfx.setMuted(!Sfx.muted); return; } }
  if (state === 'attract' && (k === ' ' || k === 'Enter')) { e.preventDefault(); startCountdown(); }
  else if (state === 'entry') {
    if (/^[a-zA-Z0-9]$/.test(k)) { initials[slot] = k.toUpperCase(); slot = Math.min(2, slot + 1); Sfx.click(); }
    else if (k === 'Backspace') { slot = Math.max(0, slot - (initials[slot] === ' ' || slot === 2 ? 0 : 1)); Sfx.click(); }
    else if (k === 'ArrowLeft') slot = Math.max(0, slot - 1);
    else if (k === 'ArrowRight') slot = Math.min(2, slot + 1);
    else if (k === 'ArrowUp') cycle(slot, 1);
    else if (k === 'ArrowDown') cycle(slot, -1);
    else if (k === 'Enter') submitEntry();
  } else if (state === 'results' && (k === ' ' || k === 'Enter')) { e.preventDefault(); startCountdown(); }
  else if (state === 'results' && (k === 'Escape')) toAttract();
});

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
function cycle(i, d) { const n = ABC.indexOf(initials[i]); initials[i] = ABC[(n + d + ABC.length) % ABC.length]; Sfx.click(); }

function shoot(x, y) {
  if (g.t < 0) return;
  g.shots++;
  const forgive = coarse ? 1.3 : 1.12;
  let hit = null;
  for (let i = g.targets.length - 1; i >= 0; i--) {
    const o = g.targets[i];
    if (Math.hypot(o.x - x, o.y - y) < o.r * forgive) { hit = o; break; }
  }
  if (!hit) {
    g.combo = 0; Sfx.whiff(); ev('whiff');
    burst(x, y, 'rgba(255,255,255,0.6)', 5, 0.3);
    return;
  }
  g.targets.splice(g.targets.indexOf(hit), 1);
  const rt = Math.round((g.t - hit.born) * 1000);
  if (hit.kind === 'storm') {
    g.stormHits++; g.combo = 0;
    const pen = 300;
    g.score = Math.max(0, g.score - pen);
    Sfx.zap(); ev('zap'); shake = 18; flash = 0.35;
    burst(x, y, C.violet, 26, 1.2); burst(x, y, C.gold, 10, 1.4);
    float(x, y, '-' + pen + ' STORM!', C.red, 40);
    if (navigator.vibrate) navigator.vibrate(120);
    return;
  }
  g.hits++;
  const prevMult = mult();
  g.combo++; g.maxCombo = Math.max(g.maxCombo, g.combo);
  let pts;
  if (hit.kind === 'comet') {
    pts = Math.round(500 * mult());
    Sfx.comet(); ev('comet'); slow = 0.45; shake = 10;
    burst(x, y, C.gold, 40, 1.6); burst(x, y, C.pink, 20, 1.2);
    float(x, y - 10, '+' + pts + ' COMET!', C.gold, 46);
  } else {
    g.rts.push(rt);
    if (!g.best || rt < g.best) g.best = rt;
    const speed = Math.max(0, Math.min(1, 1 - (rt - 200) / 900));
    pts = Math.round((60 + 240 * speed) * mult());
    Sfx.pop(g.combo); ev('pop'); shake = Math.max(shake, 4);
    burst(x, y, hit.hue ? C.mint : C.cyan, 16); burst(x, y, '#ffffff', 8, 0.7);
    float(x, y - hit.r, '+' + pts, rt < 450 ? C.gold : C.white, rt < 450 ? 40 : 32);
    if (rt < 450) float(x, y + hit.r * 0.4, rt + ' ms', C.mint, 22);
  }
  rings.push({ x, y, r: hit.r, life: 0.35, color: hit.kind === 'comet' ? C.gold : C.cyan });
  g.score += pts;
  g.lastPos = { x, y };
  if (mult() > prevMult) { Sfx.multUp(); ev('mult'); banner = { txt: 'x' + mult() + ' COMBO', sub: '', t: 0, dur: 0.9, small: true }; }
}

// ----- flow -----
function startCountdown() {
  newRun(); g.t = -2.4; setState('play'); Sfx.whoosh();
  if (!SOAK) Sfx.startMusic();
}
function toAttract() { setState('attract'); Sfx.stopMusic(); g = null; }

function endRun() {
  Sfx.stopMusic(); Sfx.fanfare(); ev('fanfare');
  g.targets = [];
  const acc = g.shots ? Math.round(g.hits / g.shots * 100) : 0;
  const rt = g.rts.length ? Math.round(g.rts.reduce((a, b) => a + b, 0) / g.rts.length) : 0;
  g.result = { score: g.score, acc, rt, bestRt: g.best || 0, combo: g.maxCombo, storms: g.stormHits, hits: g.hits, shots: g.shots };
  slot = 0;
  setState('entry');
}
function submitEntry(name) {
  const nm = (name || initials.join('')).replace(/\s/g, '').slice(0, 3) || '???';
  lastEntry = Store.add({ name: nm, ...g.result });
  lastEntry.rank = Store.rankOf(lastEntry);
  setState('results');
  if (lastEntry.rank === 1 && Store.countDay() > 1) { Sfx.comet(); burst(W / 2, H * 0.3, C.gold, 60, 2); }
}
function titleFor(score) { let t = TITLES[0][1]; for (const [s, n] of TITLES) if (score >= s) t = n; return t; }

// ----- update -----
function update(dt) {
  realT += dt; stateT += dt;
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
  if ((state === 'results' || state === 'entry') && BOOTH && realT - lastInput > (state === 'entry' ? IDLE_RESET + 10 : IDLE_RESET)) {
    if (state === 'entry') submitEntry('???');
    toAttract();
  }
}

function updatePlay(dt) {
  const before = g.t;
  g.t += dt;
  if (before < 0) {
    const b = Math.ceil(-before), a = Math.ceil(-g.t);
    if (a !== b && b > 0) { Sfx.beep(a <= 0); ev(a <= 0 ? 'go' : 'beep'); }
    if (g.t < 0) return;
  }
  const ph = g.t >= PHASES[2].at ? 2 : g.t >= PHASES[1].at ? 1 : 0;
  if (ph !== g.phase) {
    g.phase = ph; g.targets = g.targets.filter(o => o.kind !== 'puff' || ph === 0);
    banner = { txt: PHASES[ph].name, sub: PHASES[ph].sub, t: 0, dur: 1.6 };
    if (ph > 0) { Sfx.whoosh(); ev('whoosh'); }
  }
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
  for (const o of g.targets.filter(o => o.life <= 0 || (o.kind === 'comet' && (o.x < -200 || o.x > W + 200)))) {
    if (o.kind !== 'storm') { g.combo = 0; g.misses++; Sfx.miss(); ev('miss'); burst(o.x, o.y, 'rgba(180,190,220,0.6)', 8, 0.4); float(o.x, o.y, 'MISS', '#9aa6c8', 24); }
    else float(o.x, o.y, 'DODGED', C.mint, 20);
  }
  g.targets = g.targets.filter(o => o.life > 0 && !(o.kind === 'comet' && (o.x < -200 || o.x > W + 200)));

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
  buttons.push({ x, y, w, h, fn });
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

function cornerButtons() {
  const s = 44;
  btn(Sfx.muted ? 'SND OFF' : 'SND ON', W - s * 2.6 - 12, 12, s * 2.6, s, () => Sfx.setMuted(!Sfx.muted));
  if (!BOOTH && !coarse && document.fullscreenEnabled) btn('FULL', W - s * 4.6 - 22, 12, s * 1.9, s, () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); });
}

function drawTargets() {
  for (const o of g.targets) {
    const lf = o.life / o.max;
    const pop = Math.min(1, (g.t - o.born) / 0.12);
    const r = o.r * (0.6 + 0.4 * pop);
    if (o.kind === 'puff') A.puff(ctx, o.x, o.y, r, realT, lf, o.seed, o.hue);
    else if (o.kind === 'storm') A.storm(ctx, o.x, o.y, r, realT, lf, o.seed);
    else A.comet(ctx, o.x, o.y, r, realT, o.vx, o.vy);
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

function drawHUD() {
  const left = Math.max(0, RUN - Math.max(0, g.t));
  A.text(ctx, g.score.toLocaleString('en-US'), 22, 46, 44 * Math.max(0.75, S), C.white, 'left', C.cyan);
  A.text(ctx, 'SCORE', 24, 84, 15, C.sky, 'left');
  // timer bar
  const bw = Math.min(W * 0.42, 460), bx = W / 2 - bw / 2, by = 26;
  ctx.save(); A.roundRect(ctx, bx, by, bw, 18, 9); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
  const fr = left / RUN;
  if (fr > 0) { A.roundRect(ctx, bx, by, Math.max(18, bw * fr), 18, 9); ctx.fillStyle = left <= 5 ? C.red : left <= 15 ? C.gold : C.cyan; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14; ctx.fill(); }
  ctx.restore();
  for (let i = 1; i < 3; i++) { ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(bx + bw * (1 - PHASES[i].at / RUN) - 1, by - 3, 2, 24); }
  A.text(ctx, (g.phase >= 0 ? PHASES[g.phase].name : 'READY') + '  ' + left.toFixed(1) + 's', W / 2, by + 40, 18, left <= 5 ? C.red : C.white);
  // combo
  if (W > 520 || true) {
    const m = mult();
    A.text(ctx, 'x' + m, W - 24, 104, 40 * Math.max(0.75, S), m >= 3 ? C.gold : m >= 2 ? C.pink : C.white, 'right', m > 1 ? C.pink : null);
    A.text(ctx, g.combo + ' COMBO', W - 24, 140, 15, C.sky, 'right');
  }
}

function drawBanner() {
  if (!banner) return;
  const k = banner.t / banner.dur;
  const ease = k < 0.15 ? k / 0.15 : k > 0.8 ? (1 - k) / 0.2 : 1;
  const x = W / 2 + (1 - Math.min(1, k / 0.15)) * W * 0.4;
  ctx.globalAlpha = Math.max(0, ease);
  if (banner.small) A.text(ctx, banner.txt, W / 2, H * 0.2, 46 * Math.max(0.7, S), C.gold, 'center', C.pink);
  else {
    A.text(ctx, banner.txt, x, H * 0.42, 110 * Math.max(0.55, S), C.white, 'center', C.pink);
    A.text(ctx, banner.sub, x, H * 0.42 + 80 * Math.max(0.6, S), 26 * Math.max(0.7, S), C.gold);
  }
  ctx.globalAlpha = 1;
}

function drawBoard(x, y, w, rows, title) {
  A.text(ctx, title, x + w / 2, y, 20, C.gold);
  const list = Store.top(today(), rows);
  if (!list.length) { A.text(ctx, 'No flights yet today. Be the first.', x + w / 2, y + 40, 18, C.sky, 'center', null, '700'); return; }
  list.forEach((e, i) => {
    const yy = y + 36 + i * 32, me = lastEntry && e.id === lastEntry.id;
    if (me) { ctx.fillStyle = 'rgba(255,210,63,0.18)'; A.roundRect(ctx, x, yy - 14, w, 28, 8); ctx.fill(); }
    A.text(ctx, '#' + (i + 1), x + 8, yy, 18, i === 0 ? C.gold : C.sky, 'left');
    A.text(ctx, e.name, x + w * 0.24, yy, 20, C.white, 'left');
    A.text(ctx, e.score.toLocaleString('en-US'), x + w - 8, yy, 20, me ? C.gold : C.white, 'right');
  });
}

function drawAttract() {
  const s = Math.max(0.6, S);
  // floating demo crew
  A.puff(ctx, W * 0.18, H * 0.3 + Math.sin(realT) * 12, 46 * s, realT, undefined, 1);
  A.storm(ctx, W * 0.84, H * 0.28 + Math.sin(realT + 2) * 12, 42 * s, realT, undefined, 2);
  A.comet(ctx, ((realT * 0.25) % 1.4 - 0.2) * W, H * 0.12, 22 * s, realT, 1, 0.05);
  A.nim(ctx, W / 2, H * 0.62, 70 * s, realT, 'idle');
  const pulse = 1 + Math.sin(realT * 3) * 0.03;
  A.text(ctx, 'SKYFLICK', W / 2, H * 0.2, 120 * s * pulse, C.white, 'center', C.pink);
  A.text(ctx, '45 SECONDS. THREE PHASES. ONE SCORE.', W / 2, H * 0.2 + 72 * s, 22 * s, C.gold);
  if (CHALLENGE) A.text(ctx, 'A friend scored ' + CHALLENGE.toLocaleString('en-US') + '. Beat it.', W / 2, H * 0.2 + 108 * s, 22 * s, C.mint);
  const blink = Math.sin(realT * 5) > -0.3;
  if (blink) A.text(ctx, coarse ? 'TAP TO FLY' : 'CLICK TO FLY', W / 2, H * 0.43, 48 * s, C.cyan, 'center', C.cyan);
  A.text(ctx, 'Pop the happy clouds fast. Grab gold comets. Never touch a storm.', W / 2, H * 0.43 + 46 * s, 17 * s, C.white, 'center', null, '700');
  const bw = Math.min(380, W - 40);
  drawBoard(W / 2 - bw / 2, H * 0.78, bw, Math.max(1, Math.min(3, Math.floor((H * 0.2 - 30) / 32))), "TODAY'S TOP PILOTS");
  cornerButtons();
  if (!BOOTH && W > 640) btn('LEADERBOARD SCREEN', 12, 12, 220, 44, () => window.open('board.html', 'skyflick-board'));
}

function drawEntry() {
  const r = g.result, s = Math.max(0.6, S);
  A.text(ctx, 'FLIGHT COMPLETE', W / 2, H * 0.12, 54 * s, C.white, 'center', C.pink);
  A.text(ctx, r.score.toLocaleString('en-US'), W / 2, H * 0.24, 92 * s, C.gold, 'center', C.gold);
  A.text(ctx, titleFor(r.score).toUpperCase(), W / 2, H * 0.24 + 62 * s, 26 * s, C.mint);
  A.text(ctx, 'ENTER YOUR INITIALS', W / 2, H * 0.5 - 80 * s, 24 * s, C.sky);
  const bw = 96 * s, gap = 22 * s, x0 = W / 2 - (bw * 3 + gap * 2) / 2, y0 = H * 0.5;
  for (let i = 0; i < 3; i++) {
    const x = x0 + i * (bw + gap);
    btn('+', x, y0 - 54 * s, bw, 44 * s, () => { slot = i; cycle(i, 1); });
    ctx.save(); A.roundRect(ctx, x, y0, bw, bw * 1.1, 14); ctx.fillStyle = 'rgba(10,10,40,0.7)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = i === slot ? C.gold : 'rgba(255,255,255,0.4)'; ctx.stroke(); ctx.restore();
    buttons.push({ x, y: y0, w: bw, h: bw * 1.1, fn: () => { slot = i; } });
    A.text(ctx, initials[i], x + bw / 2, y0 + bw * 0.56, 70 * s, C.white, 'center', i === slot ? C.gold : null);
    btn('-', x, y0 + bw * 1.1 + 10 * s, bw, 44 * s, () => { slot = i; cycle(i, -1); });
  }
  btn('SAVE SCORE', W / 2 - 150 * s, y0 + bw * 1.1 + 76 * s, 300 * s, 64 * s, () => submitEntry(), true);
  A.text(ctx, 'Type letters or use + and -', W / 2, y0 + bw * 1.1 + 160 * s, 15 * s, C.sky, 'center', null, '700');
  cornerButtons();
}

function drawResults() {
  const r = lastEntry, s = Math.max(0.6, S);
  const wide = W > 820;
  A.nim(ctx, wide ? W * 0.14 : W * 0.5, wide ? H * 0.5 : H * 0.1, (wide ? 60 : 30) * s, realT, 'cheer');
  const cx = wide ? W * 0.42 : W / 2;
  A.text(ctx, r.name + '  #' + r.rank + ' TODAY', cx, H * (wide ? 0.13 : 0.2), 40 * s, r.rank === 1 ? C.gold : C.white, 'center', C.pink);
  A.text(ctx, r.score.toLocaleString('en-US'), cx, H * (wide ? 0.25 : 0.3), 86 * s, C.gold, 'center', C.gold);
  A.text(ctx, titleFor(r.score).toUpperCase(), cx, H * (wide ? 0.25 : 0.3) + 58 * s, 24 * s, C.mint);
  const stats = [['ACCURACY', r.acc + '%'], ['AVG REACTION', r.rt ? r.rt + ' ms' : '-'], ['FASTEST', r.bestRt ? r.bestRt + ' ms' : '-'], ['BEST COMBO', String(r.combo)], ['STORMS HIT', String(r.storms)]];
  const sy = H * (wide ? 0.43 : 0.45);
  stats.forEach(([k, v], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = cx + (col ? 1 : -1) * 130 * s, y = sy + row * 62 * s;
    A.text(ctx, v, x, y, 32 * s, C.white);
    A.text(ctx, k, x, y + 26 * s, 13 * s, C.sky);
  });
  const by = H * (wide ? 0.68 : 0.67);
  btn('FLY AGAIN', cx - 160 * s, by, 320 * s, 62 * s, () => startCountdown(), true);
  if (!BOOTH) {
    btn('SHARE CARD', cx - 160 * s, by + 74 * s, 154 * s, 50 * s, () => shareCard());
    btn('CHALLENGE', cx + 6 * s, by + 74 * s, 154 * s, 50 * s, () => copyChallenge());
  } else {
    const left = Math.max(0, Math.ceil(IDLE_RESET - (realT - lastInput)));
    A.text(ctx, 'Next pilot in ' + left + 's', cx, by + 96 * s, 18 * s, C.sky);
  }
  if (wide) drawBoard(W * 0.66, H * 0.16, Math.min(320, W * 0.3), 10, "TODAY'S TOP 10");
  cornerButtons();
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
  A.text(x, titleFor(r.score).toUpperCase() + '  /  #' + r.rank + ' TODAY', 540, 430, 40, C.mint);
  A.text(x, r.acc + '% ACCURACY   ' + (r.rt || '-') + ' MS AVG   x' + r.combo + ' COMBO', 540, 900, 34, C.white);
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
      A.text(ctx, 'Pop the happy clouds. Avoid storms.', W / 2, H * 0.62, 22 * Math.max(0.7, S), C.gold);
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
  if (toast) A.text(ctx, toast.txt, W / 2, H - 40, 20, C.white, 'center', C.cyan);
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
const soak = { runs: 0, frames: 0, fps: [], minFps: 999, maxEntities: 0, maxParts: 0, errors: 0, started: Date.now(), heapStart: 0, heapNow: 0, next: 0, scores: [] };
if (SOAK) {
  window.__soak = soak;
  addEventListener('error', () => soak.errors++);
  if (performance.memory) soak.heapStart = performance.memory.usedJSHeapSize;
}
let fpsCount = 0, fpsT = 0;
function soakStep(dt) {
  soak.frames++; fpsCount++; fpsT += dt;
  if (fpsT >= 1) { const f = fpsCount / fpsT; soak.fps.push(Math.round(f)); if (soak.fps.length > 3) soak.minFps = Math.min(soak.minFps, f); fpsCount = 0; fpsT = 0; if (soak.fps.length > 600) soak.fps.shift(); }
  soak.maxEntities = Math.max(soak.maxEntities, g ? g.targets.length : 0);
  soak.maxParts = Math.max(soak.maxParts, parts.length);
  if (performance.memory) soak.heapNow = performance.memory.usedJSHeapSize;
  if (realT < soak.next) return;
  if (state === 'attract') { onPointer(W / 2, H * 0.43); soak.next = realT + 0.5; }
  else if (state === 'play' && g.t > 0) {
    const ok = g.targets.filter(o => o.kind !== 'storm' && g.t - o.born > 0.2);
    const roll = Math.random();
    if (roll < 0.04 && g.targets.some(o => o.kind === 'storm')) { const o = g.targets.find(o => o.kind === 'storm'); onPointer(o.x, o.y); }
    else if (ok.length && roll < 0.9) { const o = ok[0]; onPointer(o.x + (Math.random() - 0.5) * o.r * 0.6, o.y + (Math.random() - 0.5) * o.r * 0.6); }
    else onPointer(Math.random() * W, 120 + Math.random() * (H - 200));
    soak.next = realT + 0.12 + Math.random() * 0.25;
  } else if (state === 'entry') { initials = ['B', 'O', 'T']; submitEntry(); soak.runs++; soak.scores.push(lastEntry.score); soak.next = realT + 1.0; }
  else if (state === 'results') { startCountdown(); soak.next = realT + 0.2; }
}
function drawSoak() {
  const avg = soak.fps.length ? Math.round(soak.fps.reduce((a, b) => a + b, 0) / soak.fps.length) : 0;
  const lines = ['SOAK TEST', 'runs ' + soak.runs, 'fps avg ' + avg + ' min ' + (soak.minFps === 999 ? '-' : Math.round(soak.minFps)), 'max targets ' + soak.maxEntities + '  max particles ' + soak.maxParts, 'errors ' + soak.errors];
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(10, H - 130, 330, 120);
  lines.forEach((l, i) => A.text(ctx, l, 20, H - 115 + i * 22, 15, i ? C.white : C.gold, 'left', null, '700'));
}

// ----- main loop -----
let last = performance.now();
function frame(now) {
  if (CAPTURE) return;
  let dt = (now - last) / 1000; last = now;
  if (!(dt > 0)) dt = 0.016;
  dt = Math.min(dt, 0.05);
  try {
    update(dt);
    if (SOAK) soakStep(dt);
    render();
  } catch (err) {
    // A booth game should never freeze: log, reset to the title screen and keep running.
    console.error(err); if (SOAK) soak.errors++;
    try { toAttract(); } catch (e) { /* ignore */ }
  }
  requestAnimationFrame(frame);
}
if (!CAPTURE) requestAnimationFrame(frame);
window.__skyflick = { get state() { return state; }, get g() { return g; }, start: startCountdown, Store };

if (!SOAK) Relay.detect();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// ----- capture mode: a human-like player for the demo video, stepped one frame at a time -----
if (CAPTURE) {
  const cap = { x: W * 0.5, y: H * 0.6, aim: null, wait: 0, name: (params.get('name') || 'SKY').toUpperCase().slice(0, 3), typed: 0, hold: 0, miss: 0 };
  window.__events = events;
  window.__cap = cap;
  window.__step = (dt) => {
    update(dt);
    if (state === 'play' && g.t > 0) {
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
            if (Math.random() < 0.06) onPointer(cap.x + o.r * 1.6, cap.y + o.r * 1.2); // the odd human miss
            else onPointer(cap.x, cap.y);
            cap.aim = null;
          }
        }
      }
    } else if (state === 'entry') {
      cap.hold += dt;
      if (cap.hold > 0.9 && cap.typed < 3 && cap.hold > 0.9 + cap.typed * 0.45) { initials[cap.typed] = cap.name[cap.typed]; slot = Math.min(2, cap.typed + 1); cap.typed++; }
      if (cap.typed >= 3 && cap.hold > 3.0) { submitEntry(); cap.typed = 0; cap.hold = 0; }
    }
    mouse.x = cap.x; mouse.y = cap.y;
    render();
  };
  window.__go = () => { Sfx.init = () => {}; startCountdown(); };
}
