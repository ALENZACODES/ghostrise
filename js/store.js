// Local leaderboard. Lives in localStorage, so it works with no network.
// Every change is broadcast so a second window (board.html) on the same machine updates live.
const BASE = 'skyflick.v1.scores';
const CAP = 2000;
const bc = ('BroadcastChannel' in self) ? new BroadcastChannel('skyflick') : null;

export function today(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export const Store = {
  ns: '',
  key() { return BASE + this.ns; },
  all() {
    try { const v = JSON.parse(localStorage.getItem(this.key()) || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  },
  _save(list) {
    if (list.length > CAP) { list.sort((a, b) => b.ts - a.ts); list = list.slice(0, CAP); }
    try { localStorage.setItem(this.key(), JSON.stringify(list)); } catch (e) { /* storage full or blocked: keep playing */ }
    return list;
  },
  add(entry) {
    const e = { ...entry, day: today(), ts: Date.now() };
    e.id = e.ts.toString(36) + Math.random().toString(36).slice(2, 7);
    this._save([...this.all(), e]);
    if (bc) bc.postMessage({ type: 'score', ns: this.ns, entry: e });
    Relay.push(e);
    return e;
  },
  // Merge scores that came from the booth relay (other play stations). Returns how many were new.
  merge(list) {
    const all = this.all(), ids = new Set(all.map(e => e.id));
    const fresh = list.filter(e => e && e.id && !ids.has(e.id));
    if (fresh.length) {
      this._save(all.concat(fresh));
      if (bc) bc.postMessage({ type: 'sync', ns: this.ns, entry: fresh[fresh.length - 1] });
    }
    return fresh.length;
  },
  top(day = today(), n = 10) {
    return this.all().filter(e => e.day === day).sort((a, b) => b.score - a.score || a.ts - b.ts).slice(0, n);
  },
  rankOf(e) { return this.top(e.day, Infinity).findIndex(x => x.id === e.id) + 1; },
  countDay(day = today()) { return this.all().filter(e => e.day === day).length; },
  dayStats(day = today()) {
    const l = this.all().filter(e => e.day === day);
    if (!l.length) return { runs: 0, bestRt: 0, avgAcc: 0, best: 0 };
    const rts = l.map(e => e.bestRt).filter(x => x > 0);
    return {
      runs: l.length,
      best: Math.max(...l.map(e => e.score)),
      bestRt: rts.length ? Math.min(...rts) : 0,
      avgAcc: Math.round(l.reduce((s, e) => s + e.acc, 0) / l.length)
    };
  },
  clearDay(day = today()) {
    this._save(this.all().filter(e => e.day !== day));
    if (bc) bc.postMessage({ type: 'reset', ns: this.ns });
  },
  csv() {
    const rows = [['day', 'time', 'name', 'score', 'accuracy', 'avg_reaction_ms', 'best_reaction_ms', 'max_combo']];
    for (const e of this.all().sort((a, b) => a.ts - b.ts)) {
      rows.push([e.day, new Date(e.ts).toLocaleTimeString(), e.name, e.score, e.acc, e.rt, e.bestRt, e.combo]);
    }
    return rows.map(r => r.join(',')).join('\r\n');
  }
};

export function onChange(fn) {
  if (bc) bc.addEventListener('message', ev => fn(ev.data));
  addEventListener('storage', ev => { if (ev.key && ev.key.startsWith(BASE)) fn({ type: 'storage' }); });
}

// Optional booth relay (server/ in this repo). When the game is served by the relay, every
// station sends its scores there and pulls everyone else's, so one board covers the whole booth.
// On GitHub Pages or any plain host the relay is simply not found and the game stays local-only.
export const Relay = {
  on: false,
  pendingKey() { return Store.key() + '.pending'; },
  async detect() {
    if (location.protocol !== 'http:') return false; // the booth relay is plain http on the local network
    try {
      const r = await fetch('api/health', { cache: 'no-store' });
      const j = r.ok ? await r.json() : {};
      this.on = j.name === 'skyflick-relay';
    } catch (e) { this.on = false; }
    if (this.on) { this.flush(); this.pull(); setInterval(() => { this.flush(); this.pull(); }, 10000); }
    return this.on;
  },
  pending() { try { return JSON.parse(localStorage.getItem(this.pendingKey()) || '[]'); } catch (e) { return []; } },
  push(e) {
    if (!this.on) return;
    const p = this.pending(); p.push(e);
    try { localStorage.setItem(this.pendingKey(), JSON.stringify(p.slice(-500))); } catch (err) { /* ignore */ }
    this.flush();
  },
  async flush() {
    const p = this.pending();
    const keep = [];
    for (const e of p) {
      try {
        const r = await fetch('api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(e) });
        if (r.status >= 500) keep.push(e); // relay trouble: retry later; 4xx means the record is bad, drop it
      } catch (err) { keep.push(e); } // network down: retry later
    }
    try { localStorage.setItem(this.pendingKey(), JSON.stringify(keep)); } catch (err) { /* ignore */ }
  },
  async pull() {
    try {
      const r = await fetch('api/scores?limit=500&day=' + today(), { cache: 'no-store' });
      if (r.ok) Store.merge(await r.json());
    } catch (e) { /* offline: local board still works */ }
  },
  listen(fn) {
    if (!this.on || !('EventSource' in self)) return;
    const es = new EventSource('api/events');
    es.addEventListener('score', ev => { try { const e = JSON.parse(ev.data); if (Store.merge([e])) fn(e); } catch (err) { /* ignore */ } });
  }
};
