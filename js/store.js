// Local leaderboard. Lives in localStorage, so it works with no network.
// Every change is broadcast so a second window (board.html) on the same machine updates live.
import { cleanName } from './rules.js';

const BASE = 'skyflick.v1.scores';
const STATION_KEY = 'skyflick.v1.stationKey';
const CAP = 2000;
const bc = ('BroadcastChannel' in globalThis) ? new BroadcastChannel('skyflick') : null;
if (bc && typeof bc.unref === 'function') bc.unref(); // Node only (unit tests): do not keep the process alive

function post(msg) { if (bc) bc.postMessage(msg); }

export function today(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function wellFormed(e) {
  return e && typeof e.id === 'string' && typeof e.day === 'string' && Number.isFinite(e.score) && Number.isFinite(e.ts);
}

export const Store = {
  ns: '',
  _list: null, _listKey: '', _tops: new Map(),
  key() { return BASE + this.ns; },
  invalidate() { this._list = null; this._tops.clear(); },

  // The parsed list is kept in memory. The title and results screens ask for the top scores on every
  // frame, and parsing a full day of scores 60 times a second is what would slow a booth down by the
  // afternoon. Treat the array and its entries as read-only; every write goes through _save().
  all() {
    const k = this.key();
    if (this._list && this._listKey === k) return this._list;
    let list = [];
    try { const v = JSON.parse(localStorage.getItem(k) || '[]'); if (Array.isArray(v)) list = v; } catch (e) { /* damaged or blocked storage: start empty */ }
    this._list = list; this._listKey = k; this._tops.clear();
    return list;
  },
  _save(list) {
    if (list.length > CAP) list = [...list].sort((a, b) => b.ts - a.ts).slice(0, CAP);
    try { localStorage.setItem(this.key(), JSON.stringify(list)); } catch (e) { /* storage full or blocked: keep playing */ }
    this._list = list; this._listKey = this.key(); this._tops.clear();
    return list;
  },
  // Writers re-read storage first, so a score another window saved a moment ago is never overwritten.
  _fresh() { this.invalidate(); return this.all(); },

  add(entry) {
    const e = { ...entry, name: cleanName(entry.name), day: today(), ts: Date.now() };
    e.id = e.ts.toString(36) + Math.random().toString(36).slice(2, 7);
    this._save([...this._fresh(), e]);
    post({ type: 'score', ns: this.ns, entry: e });
    Relay.push(e);
    return e;
  },
  // Add scores that came from the booth relay (other play stations). Returns how many were new.
  merge(list) {
    const all = this._fresh(), ids = new Set(all.map(e => e.id)), fresh = [];
    for (const e of list) {
      if (!wellFormed(e) || ids.has(e.id)) continue;
      ids.add(e.id);
      fresh.push({ ...e, name: cleanName(e.name) });
    }
    if (fresh.length) {
      this._save(all.concat(fresh));
      post({ type: 'sync', ns: this.ns, entry: fresh[fresh.length - 1] });
    }
    return fresh.length;
  },
  // Make this machine's copy of one day match the relay's. `complete` says the relay sent the whole
  // day, so a score it no longer has was removed by staff and goes from this screen too. Scores still
  // waiting to be uploaded (`keep`) and scores from the last few seconds are never touched. An empty
  // answer removes nothing unless the relay says staff cleared the day (`clearedAt`): a relay that was
  // started on the wrong scores file must not wipe every station's board.
  sync(day, list, complete, keep = new Set(), since = Date.now(), clearedAt = 0) {
    let changed = this.merge(list);
    if (!complete) return changed;
    const onRelay = new Set(list.filter(wellFormed).map(e => e.id));
    const all = this.all();
    const gone = e => onRelay.size ? !onRelay.has(e.id) : e.ts < clearedAt;
    const kept = all.filter(e => e.day !== day || !gone(e) || keep.has(e.id) || e.ts > since - 15000);
    if (kept.length !== all.length) {
      changed += all.length - kept.length;
      this._save(kept);
      post({ type: 'reset', ns: this.ns });
    }
    return changed;
  },
  top(day = today(), n = 10) {
    const k = day + '|' + n;
    let hit = this._tops.get(k);
    if (!hit || this._listKey !== this.key() || !this._list) {
      hit = this.all().filter(e => e.day === day).sort((a, b) => b.score - a.score || a.ts - b.ts).slice(0, n);
      this._tops.set(k, hit);
    }
    return hit;
  },
  rankOf(e) { return this.top(e.day, Infinity).findIndex(x => x.id === e.id) + 1; },
  // Rank a score would hold right now if it were saved (used for the live row on the board).
  rankFor(score, day = today()) {
    let rank = 1;
    for (const e of this.top(day, Infinity)) { if (e.score >= score) rank++; else break; }
    return rank;
  },
  countDay(day = today()) { return this.top(day, Infinity).length; },
  dayStats(day = today()) {
    const l = this.top(day, Infinity);
    if (!l.length) return { runs: 0, bestRt: 0, avgAcc: 0, best: 0 };
    const rts = l.map(e => e.bestRt).filter(x => x > 0);
    return {
      runs: l.length,
      best: l[0].score,
      bestRt: rts.length ? Math.min(...rts) : 0,
      avgAcc: Math.round(l.reduce((s, e) => s + (e.acc || 0), 0) / l.length)
    };
  },
  clearDay(day = today()) {
    this._save(this._fresh().filter(e => e.day !== day));
    post({ type: 'reset', ns: this.ns });
  },
  // Staff: take one score off the board.
  remove(id) {
    const all = this._fresh(), kept = all.filter(e => e.id !== id);
    Relay.unqueue(id);
    if (kept.length === all.length) return false;
    this._save(kept);
    post({ type: 'remove', ns: this.ns, id });
    return true;
  },
  // Today's scores as CSV. Pass null for every day still stored on this machine.
  csv(day = today()) {
    const rows = [['day', 'time', 'name', 'score', 'accuracy', 'flick_ms', 'fastest_flick_ms', 'max_combo', 'storms_hit']];
    const list = this.all().filter(e => day === null || e.day === day).sort((a, b) => a.ts - b.ts);
    for (const e of list) {
      rows.push([e.day, new Date(e.ts).toLocaleTimeString('en-GB'), e.name, e.score, e.acc, e.rt || '', e.bestRt || '', e.combo, e.storms === undefined ? '' : e.storms]);
    }
    return rows.map(r => r.join(',')).join('\r\n');
  }
};

// Live state of the run in progress, for the leaderboard screen. Nothing is stored.
export function live(msg) { post({ type: 'live', ns: Store.ns, ...msg }); }

// Another window on this machine changed the scores: drop the cached copy before anyone reads it.
if (bc) bc.addEventListener('message', ev => { if (ev.data && ev.data.type !== 'live') Store.invalidate(); });
if (typeof addEventListener === 'function') addEventListener('storage', ev => { if (!ev.key || ev.key.startsWith(BASE)) Store.invalidate(); });

export function onChange(fn) {
  if (bc) bc.addEventListener('message', ev => fn(ev.data));
  if (typeof addEventListener === 'function') addEventListener('storage', ev => { if (ev.key && ev.key.startsWith(BASE)) fn({ type: 'storage' }); });
}

// A station is given its key once, in the link staff open (?booth&key=...). It is kept on the machine
// and taken out of the address bar straight away.
(function takeStationKey() {
  if (typeof location === 'undefined' || typeof history === 'undefined') return;
  const p = new URLSearchParams(location.search);
  if (!p.has('key')) return;
  try { localStorage.setItem(STATION_KEY, p.get('key')); } catch (e) { /* blocked storage: the relay will refuse and say so */ }
  p.delete('key');
  const q = p.toString().replace(/=(?=&|$)/g, '');
  history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
})();

// Optional booth relay (server/ in this repo). When the game is served by the relay, every station
// sends its scores there and takes everyone else's, so one board covers the whole booth. The relay
// marks the pages it serves; on GitHub Pages or any plain host there is no mark, nothing is asked
// for, and the game stays local-only.
export const Relay = {
  expected: false, // this page was served by a booth relay
  on: false,       // the relay answered its last check
  needsKey: false, // the relay refused our scores: station key missing or wrong
  queued: 0,       // scores waiting to be uploaded
  _busy: false, _again: false, _timer: null,

  pendingKey() { return Store.key() + '.pending'; },
  pending() { try { const v = JSON.parse(localStorage.getItem(this.pendingKey()) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } },
  _setPending(list) {
    list = list.slice(-500);
    try { localStorage.setItem(this.pendingKey(), JSON.stringify(list)); } catch (e) { /* ignore */ }
    this.queued = list.length;
  },
  unqueue(id) {
    if (!this.expected) return;
    const p = this.pending(), kept = p.filter(e => e.id !== id);
    if (kept.length !== p.length) this._setPending(kept);
  },
  stationKey() { try { return localStorage.getItem(STATION_KEY) || ''; } catch (e) { return ''; } },

  async check() {
    try {
      const r = await fetch('api/health', { cache: 'no-store' });
      const j = r.ok ? await r.json() : {};
      this.on = j.name === 'skyflick-relay';
    } catch (e) { this.on = false; }
    return this.on;
  },
  // Call once per page. Keeps checking every 10 seconds, so a station that started while the relay
  // laptop was closed joins the board as soon as the laptop is back.
  async detect() {
    if (typeof document === 'undefined' || !document.querySelector('meta[name="skyflick-relay"]')) return false;
    this.expected = true;
    this.queued = this.pending().length;
    await this.tick();
    if (!this._timer) this._timer = setInterval(() => this.tick(), 10000);
    return this.on;
  },
  async tick() {
    if (await this.check()) { await this.flush(); await this.pull(); }
  },
  push(e) {
    if (!this.expected) return;
    const p = this.pending(); p.push(e);
    this._setPending(p);
    this.flush();
  },
  async flush() {
    if (!this.on) return;
    if (this._busy) { this._again = true; return; }
    this._busy = true;
    try {
      const headers = { 'Content-Type': 'application/json' };
      const key = this.stationKey();
      if (key) headers['X-Station-Key'] = key;
      const done = new Set();
      let refused = false;
      for (const e of this.pending()) {
        try {
          const r = await fetch('api/scores', { method: 'POST', headers, body: JSON.stringify(e) });
          if (r.status === 401 || r.status === 403) { refused = true; break; } // wrong or missing station key: keep every score and tell staff
          if (r.status >= 500) break;                                          // relay trouble: try again later
          done.add(e.id);                                                      // saved, or a record the relay will never accept
        } catch (err) { break; }                                               // network down: try again later
      }
      this.needsKey = refused;
      if (done.size) this._setPending(this.pending().filter(e => !done.has(e.id)));
    } finally {
      this._busy = false;
      if (this._again) { this._again = false; this.flush(); }
    }
  },
  async pull() {
    if (!this.on) return;
    const day = today(), since = Date.now();
    const keep = new Set(this.pending().map(e => e.id));
    try {
      const r = await fetch('api/scores?limit=500&day=' + day, { cache: 'no-store' });
      if (!r.ok) return;
      const list = await r.json();
      const clearedAt = Number(r.headers.get('X-Cleared-At')) || 0; // set once staff have cleared this day
      if (Array.isArray(list)) Store.sync(day, list, list.length < 500, keep, since, clearedAt);
    } catch (e) { /* offline: the local board still works */ }
  },
  // Live push from the relay to a leaderboard screen: new scores, removed scores, a cleared day.
  listen(fn) {
    if (!this.expected || !('EventSource' in globalThis)) return;
    const read = ev => { try { return JSON.parse(ev.data); } catch (e) { return null; } };
    const es = new EventSource('api/events');
    es.addEventListener('score', ev => { const e = read(ev); if (e && Store.merge([e])) fn({ type: 'score', entry: e }); });
    es.addEventListener('remove', ev => { const m = read(ev); if (m && Store.remove(m.id)) fn({ type: 'remove' }); });
    es.addEventListener('reset', ev => { const m = read(ev); if (m && m.day) { Store.clearDay(m.day); fn({ type: 'reset' }); } });
  }
};
