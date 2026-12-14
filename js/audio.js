// Synthesized sound: every effect and the music loop are generated live with the Web Audio API.
export const Sfx = {
  ctx: null, master: null, muted: false, musicOn: false, _timer: null, _step: 0, _next: 0,

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(this.ctx.destination);
  },

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.55;
  },

  tone(freq, dur, type = 'sine', vol = 0.3, slideTo = 0, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },

  noise(dur, vol = 0.2, freq = 1200, delay = 0, type = 'bandpass') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
  },

  pop(combo = 0) {
    const f = 480 * Math.pow(2, Math.min(combo, 24) / 24);
    this.tone(f, 0.1, 'triangle', 0.32, f * 0.55);
    this.tone(f * 2, 0.06, 'sine', 0.14);
    this.noise(0.05, 0.12, 3000);
  },
  multUp() { [0, 4, 7].forEach((s, i) => this.tone(660 * 2 ** (s / 12), 0.12, 'square', 0.09, 0, i * 0.045)); },
  miss() { this.tone(160, 0.16, 'sawtooth', 0.12, 70); },
  whiff() { this.noise(0.06, 0.06, 600); },
  zap() { this.noise(0.3, 0.35, 1600); this.tone(110, 0.32, 'square', 0.18, 45); },
  comet() { [0, 4, 7, 12, 16].forEach((s, i) => this.tone(700 * 2 ** (s / 12), 0.14, 'square', 0.1, 0, i * 0.04)); this.noise(0.4, 0.1, 5000, 0, 'highpass'); },
  beep(hi) { this.tone(hi ? 1046 : 523, hi ? 0.35 : 0.15, 'square', 0.16); },
  tick() { this.tone(1400, 0.04, 'square', 0.08); },
  whoosh() { this.noise(0.45, 0.18, 900, 0, 'lowpass'); },
  click() { this.tone(900, 0.035, 'square', 0.08); },
  // Ghost race: a new best place, and the moment a run moves onto pace for first.
  pass() { this.tone(988, 0.07, 'triangle', 0.13); this.tone(1319, 0.11, 'triangle', 0.13, 0, 0.06); },
  ace() { [0, 7, 12].forEach((s, i) => this.tone(784 * 2 ** (s / 12), 0.16, 'triangle', 0.14, 0, i * 0.07)); },
  // The climb: a flight that takes the whole booth into a new layer.
  layer() {
    [0, 5, 9, 12, 17].forEach((s, i) => this.tone(587 * 2 ** (s / 12), i === 4 ? 0.45 : 0.12, 'triangle', 0.13, 0, i * 0.08));
    this.noise(0.5, 0.07, 4200, 0.1, 'highpass');
  },
  fanfare() {
    const n = [0, 4, 7, 12, 7, 12, 16];
    n.forEach((s, i) => this.tone(523 * 2 ** (s / 12), i === n.length - 1 ? 0.6 : 0.13, 'square', 0.12, 0, i * 0.1));
  },

  // Simple 128 bpm loop: kick, hat and a bass arpeggio, scheduled ahead of time.
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true; this._step = 0; this._next = this.ctx.currentTime + 0.05;
    const stepDur = 60 / 128 / 4;
    const bass = [45, 45, 57, 45, 48, 48, 60, 48, 43, 43, 55, 43, 50, 50, 62, 52];
    const sched = () => {
      while (this._next < this.ctx.currentTime + 0.12) {
        const s = this._step % 16, t = this._next - this.ctx.currentTime;
        if (s % 4 === 0) { this.tone(130, 0.14, 'sine', 0.28, 45, t); }
        if (s % 2 === 1) this.noise(0.03, 0.05, 8000, t, 'highpass');
        if (s % 2 === 0) {
          const bar = Math.floor(this._step / 16) % 4;
          const note = bass[(bar * 4 + s / 2) % 16];
          this.tone(440 * 2 ** ((note - 69) / 12), stepDur * 1.8, 'sawtooth', 0.05, 0, t);
        }
        this._step++; this._next += stepDur;
      }
    };
    sched();
    this._timer = setInterval(sched, 25);
  },
  stopMusic() { this.musicOn = false; clearInterval(this._timer); this._timer = null; }
};
