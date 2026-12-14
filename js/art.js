// All characters and scenery are drawn in code. No image files, no third-party art.
export const C = {
  ink: '#0b1033', cyan: '#3ad6ff', sky: '#7cc4ff', pink: '#ff4fa8', gold: '#ffd23f',
  red: '#ff3b5c', white: '#f4f8ff', mint: '#5cffc8', violet: '#8a5cff'
};
export const FONT = '"Arial Black", "Segoe UI Black", "Helvetica Neue", system-ui, sans-serif';

const stars = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random() * 0.62, p: Math.random() * 6.28, s: Math.random() * 1.7 + 0.4 }));
const clouds = Array.from({ length: 12 }, () => ({ x: Math.random(), y: 0.08 + Math.random() * 0.62, s: 0.5 + Math.random() * 1.3, sp: 0.004 + Math.random() * 0.014, a: 0.05 + Math.random() * 0.09 }));

export function sky(ctx, W, H, t, heat = 0) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#060924');
  g.addColorStop(0.5, '#1a1360');
  g.addColorStop(0.78, heat > 0 ? '#7a1f6a' : '#4e1f7c');
  g.addColorStop(1, '#ff5a8a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  for (const s of stars) {
    const a = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.3 + s.p));
    ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')';
    ctx.fillRect(s.x * W, s.y * H, s.s, s.s);
  }

  // sun
  const hy = H * 0.76, sr = Math.min(W, H) * 0.2;
  const sg = ctx.createLinearGradient(0, hy - sr, 0, hy);
  sg.addColorStop(0, '#ffe36e'); sg.addColorStop(1, '#ff3f8f');
  ctx.save();
  ctx.beginPath(); ctx.arc(W / 2, hy, sr, Math.PI, 0); ctx.closePath(); ctx.clip();
  ctx.fillStyle = sg; ctx.fillRect(W / 2 - sr, hy - sr, sr * 2, sr);
  ctx.fillStyle = '#2a1460';
  for (let i = 0; i < 6; i++) { const yy = hy - sr * 0.08 - i * sr * 0.14; ctx.fillRect(W / 2 - sr, yy, sr * 2, 2 + i * 0.6); }
  ctx.restore();

  // drifting clouds
  for (const c of clouds) {
    const x = ((c.x + t * c.sp) % 1.3 - 0.15) * W, y = c.y * H, r = 40 * c.s * Math.min(W, H) / 700;
    ctx.fillStyle = 'rgba(200,220,255,' + c.a + ')';
    blob(ctx, x, y, r);
    ctx.fill();
  }

  // horizon grid
  ctx.save();
  ctx.fillStyle = '#12093a';
  ctx.fillRect(0, hy, W, H - hy);
  ctx.strokeStyle = heat > 0 ? 'rgba(255,90,150,0.75)' : 'rgba(255,79,168,0.55)';
  ctx.lineWidth = 1.5;
  const off = (t * 0.6) % 1;
  for (let i = 0; i < 14; i++) {
    const z = (i + off) / 14;
    const y = hy + (H - hy) * z * z;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  for (let i = -12; i <= 12; i++) {
    ctx.beginPath(); ctx.moveTo(W / 2 + i * W * 0.02, hy); ctx.lineTo(W / 2 + i * W * 0.16, H); ctx.stroke();
  }
  const hg = ctx.createLinearGradient(0, hy - 8, 0, hy + 8);
  hg.addColorStop(0, 'rgba(255,120,200,0)'); hg.addColorStop(0.5, 'rgba(255,160,220,0.9)'); hg.addColorStop(1, 'rgba(255,120,200,0)');
  ctx.fillStyle = hg; ctx.fillRect(0, hy - 8, W, 16);
  ctx.restore();
}

export function blob(ctx, x, y, r) {
  ctx.beginPath();
  const parts = [[-0.48, 0.12, 0.55], [0.48, 0.12, 0.55], [-0.12, -0.22, 0.62], [0.22, -0.12, 0.55], [0, 0.22, 0.6]];
  for (const [dx, dy, rr] of parts) {
    ctx.moveTo(x + dx * r + rr * r, y + dy * r);
    ctx.arc(x + dx * r, y + dy * r, rr * r, 0, Math.PI * 2);
  }
}

function eyes(ctx, x, y, r, t, seed, angry) {
  const blink = (Math.sin(t * 2.1 + seed * 7) > 0.985) ? 0.15 : 1;
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#141838';
    ctx.beginPath(); ctx.ellipse(x + s * r * 0.24, y - r * 0.02, r * 0.1, r * 0.14 * blink, 0, 0, 6.29); ctx.fill();
    if (blink > 0.5) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + s * r * 0.24 + r * 0.035, y - r * 0.07, r * 0.035, 0, 6.29); ctx.fill(); }
    if (angry) {
      ctx.strokeStyle = '#141838'; ctx.lineWidth = r * 0.07; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x + s * r * 0.38, y - r * 0.26); ctx.lineTo(x + s * r * 0.12, y - r * 0.16); ctx.stroke();
    }
  }
}

// Puff: the friendly cloud you flick to.
export function puff(ctx, x, y, r, t, life, seed = 0, hue = 0) {
  const bob = Math.sin(t * 4 + seed * 9) * r * 0.05;
  y += bob;
  ctx.save();
  ctx.shadowColor = hue ? C.mint : C.cyan; ctx.shadowBlur = r * 0.6;
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r * 1.2);
  g.addColorStop(0, '#ffffff'); g.addColorStop(1, hue ? '#9ff5d8' : '#a9dcff');
  ctx.fillStyle = g; blob(ctx, x, y, r); ctx.fill();
  ctx.restore();
  eyes(ctx, x, y, r, t, seed, false);
  ctx.strokeStyle = '#141838'; ctx.lineWidth = r * 0.06; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(x, y + r * 0.12, r * 0.12, 0.2, Math.PI - 0.2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,110,170,0.55)';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + s * r * 0.42, y + r * 0.12, r * 0.09, r * 0.055, 0, 0, 6.29); ctx.fill(); }
  if (life !== undefined) ring(ctx, x, y - bob, r * 1.32, life);
}

export function ring(ctx, x, y, r, life) {
  ctx.save();
  ctx.lineWidth = Math.max(3, r * 0.07); ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = life < 0.3 ? C.red : life < 0.6 ? C.gold : C.cyan;
  ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 10;
  ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, life)); ctx.stroke();
  ctx.restore();
}

// Storm: the grumpy cloud you must NOT hit.
export function storm(ctx, x, y, r, t, seed = 0) {
  const jit = Math.sin(t * 40 + seed) * r * 0.015;
  x += jit;
  ctx.save();
  const pulse = 0.5 + 0.5 * Math.sin(t * 10);
  ctx.shadowColor = C.red; ctx.shadowBlur = r * (0.4 + pulse * 0.6);
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r * 1.2);
  g.addColorStop(0, '#8d58c9'); g.addColorStop(1, '#341554');
  ctx.fillStyle = g; blob(ctx, x, y, r); ctx.fill();
  ctx.restore();
  // bolt
  ctx.save();
  ctx.fillStyle = C.gold; ctx.shadowColor = C.gold; ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(x + r * 0.05, y + r * 0.45); ctx.lineTo(x - r * 0.2, y + r * 0.95); ctx.lineTo(x, y + r * 0.92);
  ctx.lineTo(x - r * 0.12, y + r * 1.35); ctx.lineTo(x + r * 0.25, y + r * 0.8); ctx.lineTo(x + r * 0.05, y + r * 0.82); ctx.lineTo(x + r * 0.2, y + r * 0.45);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.save();
  eyes(ctx, x, y, r, t, seed, true);
  ctx.strokeStyle = '#141838'; ctx.lineWidth = r * 0.06; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(x, y + r * 0.3, r * 0.12, Math.PI + 0.3, -0.3); ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(255,59,92,' + (0.5 + pulse * 0.5).toFixed(2) + ')'; ctx.lineWidth = 3; ctx.setLineDash([8, 7]);
  ctx.beginPath(); ctx.arc(x, y, r * 1.3, t * 2, t * 2 + 6.29); ctx.stroke();
  ctx.restore();
}

// Comet: a fast golden star worth big points.
export function comet(ctx, x, y, r, t, vx, vy) {
  const sp = Math.hypot(vx, vy) || 1, ux = -vx / sp, uy = -vy / sp;
  ctx.save();
  const tg = ctx.createLinearGradient(x, y, x + ux * r * 6, y + uy * r * 6);
  tg.addColorStop(0, 'rgba(255,210,63,0.9)'); tg.addColorStop(1, 'rgba(255,79,168,0)');
  ctx.strokeStyle = tg; ctx.lineWidth = r * 1.1; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ux * r * 6, y + uy * r * 6); ctx.stroke();
  ctx.shadowColor = C.gold; ctx.shadowBlur = r;
  ctx.fillStyle = C.gold;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5 + t * 3, rr = i % 2 ? r * 0.5 : r * 1.05;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#141838';
  ctx.beginPath(); ctx.arc(x - r * 0.18, y - r * 0.08, r * 0.08, 0, 6.29); ctx.arc(x + r * 0.18, y - r * 0.08, r * 0.08, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#141838'; ctx.lineWidth = r * 0.08;
  ctx.beginPath(); ctx.arc(x, y + r * 0.05, r * 0.18, 0.2, Math.PI - 0.2); ctx.stroke();
}

// Nim: the pilot who hosts the game.
export function nim(ctx, x, y, s, t, mood = 'idle') {
  const cheer = mood === 'cheer';
  const bob = Math.sin(t * (cheer ? 9 : 3)) * s * (cheer ? 0.08 : 0.04);
  y += bob;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // scarf
  ctx.strokeStyle = C.pink; ctx.lineWidth = s * 0.16;
  ctx.beginPath(); ctx.moveTo(x - s * 0.1, y + s * 0.5);
  for (let i = 1; i <= 6; i++) ctx.lineTo(x - s * 0.1 - i * s * 0.17, y + s * 0.48 + Math.sin(t * 8 - i * 0.9) * s * 0.07 * i * 0.5);
  ctx.stroke();
  // body
  const bg = ctx.createLinearGradient(x, y + s * 0.5, x, y + s * 1.4);
  bg.addColorStop(0, '#2fb8e8'); bg.addColorStop(1, '#1a4fa8');
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.ellipse(x, y + s * 0.95, s * 0.48, s * 0.5, 0, 0, 6.29); ctx.fill();
  // arms
  ctx.strokeStyle = '#1f7fc9'; ctx.lineWidth = s * 0.17;
  for (const sd of [-1, 1]) {
    const ang = cheer ? -1.1 + Math.sin(t * 9 + sd) * 0.25 : 0.7;
    ctx.beginPath(); ctx.moveTo(x + sd * s * 0.36, y + s * 0.75);
    ctx.lineTo(x + sd * s * (0.36 + Math.cos(ang) * 0.42), y + s * 0.75 + Math.sin(ang) * s * 0.42); ctx.stroke();
  }
  // head
  ctx.fillStyle = '#ffd2a8';
  ctx.beginPath(); ctx.arc(x, y, s * 0.5, 0, 6.29); ctx.fill();
  // cap
  ctx.fillStyle = '#23285e';
  ctx.beginPath(); ctx.arc(x, y - s * 0.05, s * 0.53, Math.PI * 1.02, Math.PI * 1.98); ctx.closePath(); ctx.fill();
  ctx.fillRect(x - s * 0.56, y - s * 0.1, s * 0.12, s * 0.38);
  ctx.fillRect(x + s * 0.44, y - s * 0.1, s * 0.12, s * 0.38);
  // goggles
  for (const sd of [-1, 1]) {
    ctx.fillStyle = '#e8eefc'; ctx.beginPath(); ctx.arc(x + sd * s * 0.2, y - s * 0.3, s * 0.15, 0, 6.29); ctx.fill();
    ctx.fillStyle = C.cyan; ctx.beginPath(); ctx.arc(x + sd * s * 0.2, y - s * 0.3, s * 0.11, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + sd * s * 0.2 - s * 0.04, y - s * 0.34, s * 0.035, 0, 6.29); ctx.fill();
  }
  // face
  ctx.fillStyle = '#141838';
  ctx.beginPath(); ctx.arc(x - s * 0.17, y + s * 0.02, s * 0.055, 0, 6.29); ctx.arc(x + s * 0.17, y + s * 0.02, s * 0.055, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#141838'; ctx.lineWidth = s * 0.05;
  ctx.beginPath();
  if (cheer) { ctx.fillStyle = '#7a1f3a'; ctx.arc(x, y + s * 0.18, s * 0.14, 0, Math.PI); ctx.fill(); }
  else { ctx.arc(x, y + s * 0.14, s * 0.12, 0.25, Math.PI - 0.25); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,110,150,0.5)';
  ctx.beginPath(); ctx.ellipse(x - s * 0.32, y + s * 0.15, s * 0.07, s * 0.045, 0, 0, 6.29); ctx.ellipse(x + s * 0.32, y + s * 0.15, s * 0.07, s * 0.045, 0, 0, 6.29); ctx.fill();
  ctx.restore();
}

// Nothing on screen is drawn smaller than this, so labels stay readable on a phone.
export const MIN_TEXT = 12;

// Largest size up to `size` at which `str` fits into `maxW` pixels.
export function fit(ctx, str, size, maxW, weight = '900') {
  ctx.save();
  ctx.font = weight + ' ' + Math.round(size) + 'px ' + FONT;
  const w = ctx.measureText(str).width;
  ctx.restore();
  return w > maxW ? Math.max(MIN_TEXT, size * maxW / w) : size;
}

export function text(ctx, str, x, y, size, color = C.white, align = 'center', glow = null, weight = '900') {
  size = Math.max(MIN_TEXT, size);
  ctx.save();
  ctx.font = weight + ' ' + Math.round(size) + 'px ' + FONT;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = size * 0.45; }
  ctx.lineWidth = Math.max(2, size * 0.12); ctx.strokeStyle = 'rgba(8,8,30,0.85)'; ctx.lineJoin = 'round';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
