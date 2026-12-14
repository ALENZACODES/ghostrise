// Local scores and the optional booth relay. One play window per browser profile;
// use the relay when several play stations share a leaderboard.
import { cleanName, isPace } from './rules.js';

const BASE = 'skyflick.v1.scores';
const LIVE = 'skyflick.v1.live';
const STATION_KEY = 'skyflick.v1.stationKey';
const CAP = 2000;
const SKY = /^[A-Z0-9-]{1,16}$/;
const RULES = /^[a-z0-9][a-z0-9.-]{0,23}$/;
let bc = null;
try { if (typeof BroadcastChannel === 'function') bc = new BroadcastChannel('skyflick'); } catch (e) { /* use storage events when the channel is blocked */ }
if (bc && typeof bc.unref === 'function') bc.unref();
const listeners = new Set();
const memory = new Map();
let stationKeyInMemory = '';

function post(msg) { if (bc) bc.postMessage(msg); }
function notify(msg) { for (const fn of listeners) fn(msg); }

export function today(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// A score without a known sky and rules stays in the archive. Never guess its context from the
// date: older builds and challenge links could put several different skies on that day's board.
function hasContext(e) { return e.sky !== undefined || e.rules !== undefined; }
function validContext(e) {
  return e && typeof e.sky === 'string' && SKY.test(e.sky)
    && typeof e.rules === 'string' && RULES.test(e.rules);
}
function inContext(e, context) {
  return context === null || validContext(context) && e.sky === context.sky && e.rules === context.rules;
}
function contextKey(context) {
  return context === null ? '*' : validContext(context) ? context.sky + '|' + context.rules : '!';
}
function validPace(text, finalScore) {
  if (!isPace(text)) return false;
  const values = text.split('.').map(v => parseInt(v, 36));
  return values.every(v => v <= 1000000) && values[values.length - 1] === finalScore;
}

function wellFormed(e) {
  return e && typeof e.id === 'string' && /^[a-z0-9]{4,24}$/.test(e.id)
    && typeof e.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.day)
    && Number.isSafeInteger(e.score) && e.score >= 0 && e.score <= 1000000
    && Number.isSafeInteger(e.ts) && e.ts >= 0
    && (!hasContext(e) || validContext(e));
}

function cleanList(list) {
  const seen = new Set(), out = [];
  for (const e of list) {
    if (!wellFormed(e) || seen.has(e.id)) continue;
    seen.add(e.id);
    const score = { ...e, name: cleanName(e.name) };
    for (const [key, max] of [['acc', 100], ['rt', 60000], ['bestRt', 60000], ['combo', 10000], ['storms', 10000]]) {
      score[key] = Number.isFinite(e[key]) ? Math.max(0, Math.min(max, Math.floor(e[key]))) : 0;
    }
    // The run's pace travels as text. Anything else in that field is dropped, and the score stays.
    if (!validPace(score.pace, score.score)) delete score.pace;
    out.push(score);
  }
  return out;
}

function recordFor(key) {
  if (!memory.has(key)) memory.set(key, { list: [], dirty: false, removed: new Set(), persistent: true });
  return memory.get(key);
}

// A failed write remains authoritative in this tab. Re-reading an older disk copy must never
// throw away a score, or resurrect a removal, just because storage is full or blocked.
function readList(key) {
  const rec = recordFor(key);
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(parsed)) throw new Error('invalid score list');
    const disk = cleanList(parsed);
    rec.list = rec.dirty ? cleanList([...rec.list, ...disk]).filter(e => !rec.removed.has(e.id)) : disk;
    rec.persistent = !rec.dirty;
  } catch (e) {
    rec.persistent = false;
  }
  return rec;
}

function writeList(key, list) {
  const rec = recordFor(key), ids = new Set(list.map(e => e.id));
  for (const e of rec.list) if (!ids.has(e.id)) rec.removed.add(e.id);
  for (const id of ids) rec.removed.delete(id);
  rec.list = list;
  try {
    localStorage.setItem(key, JSON.stringify(list));
    rec.dirty = false; rec.persistent = true; rec.removed.clear();
  } catch (e) {
    rec.dirty = true; rec.persistent = false;
  }
  return rec;
}

function ranking(a, b) { return b.score - a.score || a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); }

// Keep today's best ten in each known context before filling with the newest scores. An archive
// is its own group. The overall cap still applies if the station has more than 200 full groups.
// Counts and averages describe this retained list; the relay keeps its complete score log.
function trim(list) {
  if (list.length <= CAP) return list;
  const groups = new Map(), leaders = [];
  for (const e of list.filter(e => e.day === today()).sort(ranking)) {
    const key = hasContext(e) ? contextKey(e) : 'archive', count = groups.get(key) || 0;
    if (count < 10 && leaders.length < CAP) { leaders.push(e); groups.set(key, count + 1); }
  }
  const ids = new Set(leaders.map(e => e.id));
  return leaders.concat(list.filter(e => !ids.has(e.id)).sort((a, b) => b.ts - a.ts).slice(0, CAP - leaders.length));
}

export const Store = {
  ns: '',
  cap: CAP,
  persistent: true,
  _list: null, _listKey: '', _tops: new Map(),
  key() { return BASE + this.ns; },
  invalidate() { this._list = null; this._tops.clear(); },

  // The parsed list is cached between writes, including on title and results animation frames.
  all() {
    const key = this.key();
    if (this._list && this._listKey === key) return this._list;
    const rec = readList(key);
    this.persistent = rec.persistent;
    this._list = trim(rec.list); this._listKey = key; this._tops.clear();
    return this._list;
  },
  _save(list) {
    list = trim(cleanList(list));
    const rec = writeList(this.key(), list);
    this.persistent = rec.persistent;
    this._list = list; this._listKey = this.key(); this._tops.clear();
    return list;
  },
  // Re-read before a mutation to include completed writes from the other screen.
  // localStorage does not provide a transaction across two simultaneous play windows.
  _fresh() { this.invalidate(); return this.all(); },

  add(entry) {
    let e = { ...entry, name: cleanName(entry.name), day: entry.day === undefined ? today() : entry.day, ts: Date.now() };
    e.id = e.ts.toString(36) + Math.random().toString(36).slice(2, 7);
    e = cleanList([e])[0];
    if (!e) throw new Error('invalid score');
    this._save([...this._fresh(), e]);
    post({ type: 'score', ns: this.ns, entry: e });
    Relay.push(e);
    return e;
  },
  merge(list, broadcast = true) {
    const all = this._fresh(), ids = new Set(all.map(e => e.id)), fresh = [];
    for (const e of cleanList(list)) {
      if (ids.has(e.id) || (Relay.expected && Relay.isRetired(e))) continue;
      ids.add(e.id); fresh.push(e);
    }
    if (fresh.length) {
      this._save(all.concat(fresh));
      if (broadcast) post({ type: 'sync', ns: this.ns, entry: fresh[fresh.length - 1] });
    }
    return fresh.length;
  },
  // Only a complete snapshot can remove scores by absence. Recent and queued local scores stay;
  // explicit staff removals and clear watermarks are applied separately, even on a partial day.
  sync(day, list, complete, keep = new Set(), since = Date.now(), clearedAt = 0, context = null) {
    const scoped = list.filter(e => wellFormed(e) && inContext(e, context));
    let changed = this.merge(scoped);
    if (!complete) return changed;
    const onRelay = new Set(scoped.map(e => e.id));
    const all = this.all();
    const gone = e => onRelay.size ? !onRelay.has(e.id) : e.ts <= clearedAt && clearedAt > 0;
    const kept = all.filter(e => e.day !== day || !inContext(e, context) || !gone(e) || keep.has(e.id) || e.ts > since - 15000);
    if (kept.length !== all.length) {
      changed += all.length - kept.length;
      this._save(kept);
      post({ type: 'refresh', ns: this.ns });
    }
    return changed;
  },
  top(day = today(), n = 10, context = null) {
    const key = day + '|' + n + '|' + contextKey(context);
    let hit = this._tops.get(key);
    if (!hit || this._listKey !== this.key() || !this._list) {
      hit = this.all().filter(e => e.day === day && inContext(e, context)).sort(ranking).slice(0, n);
      this._tops.set(key, hit);
    }
    return hit;
  },
  rankOf(e) {
    const stored = this.all().find(x => x.id === e.id);
    if (!stored) return 0;
    const list = hasContext(stored) ? this.top(stored.day, Infinity, stored)
      : this.top(stored.day, Infinity).filter(x => !hasContext(x));
    return list.findIndex(x => x.id === stored.id) + 1;
  },
  rankFor(score, day = today(), context = null) {
    let rank = 1;
    for (const e of this.top(day, Infinity, context)) { if (e.score >= score) rank++; else break; }
    return rank;
  },
  countDay(day = today(), context = null) { return this.top(day, Infinity, context).length; },
  dayStats(day = today(), context = null) {
    const list = this.top(day, Infinity, context);
    if (!list.length) return { runs: 0, bestRt: 0, avgAcc: 0, best: 0 };
    const rts = list.map(e => e.bestRt).filter(v => v > 0);
    return {
      runs: list.length, best: list[0].score,
      bestRt: rts.length ? Math.min(...rts) : 0,
      avgAcc: Math.round(list.reduce((sum, e) => sum + e.acc, 0) / list.length)
    };
  },
  clearDay(day = today(), cutoff = Date.now(), broadcast = true) {
    const all = this._fresh(), kept = all.filter(e => e.day !== day || e.ts > cutoff);
    if (kept.length !== all.length) this._save(kept);
    Relay.unqueueDay(day, cutoff);
    if (broadcast) post({ type: 'reset', ns: this.ns, day, clearedAt: cutoff });
  },
  remove(id, broadcast = true) {
    return this.removeMany([id], broadcast) > 0;
  },
  removeMany(ids, broadcast = true) {
    const gone = new Set(ids), all = this._fresh(), kept = all.filter(e => !gone.has(e.id));
    Relay.unqueueMany(gone);
    if (kept.length === all.length) return false;
    this._save(kept);
    if (broadcast) post({ type: 'removes', ns: this.ns, ids: [...gone] });
    return all.length - kept.length;
  },
  csv(day = today()) {
    const rows = [['day', 'time', 'name', 'score', 'accuracy', 'flick_ms', 'fastest_flick_ms', 'max_combo', 'storms_hit', 'sky', 'rules']];
    const list = this.all().filter(e => day === null || e.day === day).sort((a, b) => a.ts - b.ts);
    for (const e of list) {
      rows.push([e.day, new Date(e.ts).toLocaleTimeString('en-GB'), e.name, e.score, e.acc, e.rt || '', e.bestRt || '', e.combo, e.storms, e.sky || '', e.rules || '']);
    }
    return rows.map(row => row.join(',')).join('\r\n');
  }
};

// Live data is transient. The storage-event fallback is used only without BroadcastChannel.
export function live(msg) {
  const message = { type: 'live', ns: Store.ns, ...msg };
  if (bc) post(message);
  else {
    try { localStorage.setItem(LIVE + Store.ns, JSON.stringify({ ...message, at: Date.now() })); } catch (e) { /* no cross-window channel */ }
  }
}

function receive(msg) {
  if (!msg) return;
  if (msg.ns === Store.ns && msg.type !== 'live') {
    Store.invalidate();
    // Also carry the score itself: a storage failure in the play window must not hide it from an
    // already-open board. This does not make a memory-only score durable.
    if ((msg.type === 'score' || msg.type === 'sync') && wellFormed(msg.entry)) Store.merge([msg.entry], false);
    if (msg.type === 'remove' || msg.type === 'removes') {
      const ids = msg.type === 'remove' ? [msg.id] : Array.isArray(msg.ids) ? msg.ids : [];
      if (Relay.expected) for (const id of ids) Relay.retire(id);
      Store.removeMany(ids, false);
    }
    if (msg.type === 'reset' && msg.day) {
      const cutoff = msg.clearedAt || Date.now();
      if (Relay.expected) Relay.retireDay(msg.day, cutoff);
      Store.clearDay(msg.day, cutoff, false);
    }
  }
  notify(msg);
}
if (bc) bc.addEventListener('message', ev => receive(ev.data));
if (typeof addEventListener === 'function') addEventListener('storage', ev => {
  if (ev.key && ev.key.startsWith(LIVE)) {
    if (!bc && ev.newValue) { try { receive(JSON.parse(ev.newValue)); } catch (e) { /* invalid live message */ } }
  } else if (!ev.key || ev.key === Store.key()) {
    Store.invalidate(); notify({ type: 'storage', ns: Store.ns });
  }
});
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

(function takeStationKey() {
  if (typeof location === 'undefined' || typeof history === 'undefined') return;
  const params = new URLSearchParams(location.search);
  if (!params.has('key')) return;
  stationKeyInMemory = params.get('key') || '';
  try { localStorage.setItem(STATION_KEY, stationKeyInMemory); } catch (e) { /* usable until this tab closes */ }
  params.delete('key');
  const query = params.toString().replace(/=(?=&|$)/g, '');
  history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + location.hash);
})();

// Cover the entire response, not just the headers. A stalled body must release the upload lock.
async function requestJSON(url, options, timeout) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(new Error('relay timeout')); }, timeout);
  });
  try {
    return await Promise.race([deadline, (async () => {
      const response = await fetch(url, { ...options, signal: controller.signal });
      let data = null;
      try { data = await response.json(); } catch (e) { if (response.ok) throw e; }
      return { response, data };
    })()]);
  } finally { clearTimeout(timer); }
}

export const Relay = {
  expected: false,
  on: false,
  needsKey: false,
  queued: 0,
  queuePersistent: true,
  lastError: '',
  snapshotDay: '', snapshotCount: 0, snapshotComplete: false,
  context: null, // the game and board supply a pair or a getter so the daily sky can roll over
  timeoutMs: 5000,
  _busy: false, _again: false, _timer: null, _tick: null, _events: null,
  _accepted: new Map(), _lastAccepted: new Map(), _retired: new Map(),

  currentContext() {
    const context = typeof this.context === 'function' ? this.context() : this.context;
    if (context == null) return null;
    if (!validContext(context)) throw new Error('invalid relay context');
    return { sky: context.sky, rules: context.rules };
  },

  accepted() {
    const key = Store.key();
    if (!this._accepted.has(key)) this._accepted.set(key, new Map());
    return this._accepted.get(key);
  },
  retirements() {
    const key = Store.key();
    if (!this._retired.has(key)) this._retired.set(key, { ids: new Set(), days: new Map() });
    return this._retired.get(key);
  },
  retire(id) { this.retirements().ids.add(id); },
  retireDay(day, cutoff) {
    const days = this.retirements().days;
    days.set(day, Math.max(days.get(day) || 0, cutoff));
  },
  retired(id) { return this.retirements().ids.has(id); },
  isRetired(entry) {
    const retired = this.retirements(), cutoff = retired.days.get(entry.day);
    return retired.ids.has(entry.id) || (cutoff !== undefined && entry.ts <= cutoff);
  },
  confirm(entry, posted = false) {
    if (!wellFormed(entry) || this.isRetired(entry)) return;
    const accepted = this.accepted();
    accepted.set(entry.id, entry);
    while (accepted.size > CAP) accepted.delete(accepted.keys().next().value);
    if (posted) this._lastAccepted.set(Store.key(), entry);
  },
  confirmed(id) { return !this.retired(id) && (this.accepted().has(id) || this._lastAccepted.get(Store.key())?.id === id); },
  pendingKey() { return Store.key() + '.pending'; },
  pending() {
    const rec = readList(this.pendingKey());
    this.queuePersistent = rec.persistent; this.queued = rec.list.length;
    return [...rec.list];
  },
  _setPending(list) {
    // Unconfirmed scores are never silently truncated, even if the display has reached its cap.
    const rec = writeList(this.pendingKey(), cleanList(list));
    this.queuePersistent = rec.persistent; this.queued = rec.list.length;
  },
  unqueue(id) {
    this.unqueueMany(new Set([id]));
  },
  unqueueMany(ids) {
    for (const id of ids) this.accepted().delete(id);
    if (ids.has(this._lastAccepted.get(Store.key())?.id)) this._lastAccepted.delete(Store.key());
    if (!this.expected) return;
    const list = this.pending(), kept = list.filter(e => !ids.has(e.id));
    if (kept.length !== list.length) this._setPending(kept);
  },
  unqueueDay(day, cutoff) {
    for (const entry of this.accepted().values()) if (entry.day === day && entry.ts <= cutoff) this.accepted().delete(entry.id);
    const last = this._lastAccepted.get(Store.key());
    if (last && last.day === day && last.ts <= cutoff) this._lastAccepted.delete(Store.key());
    if (!this.expected) return;
    const list = this.pending(), kept = list.filter(e => e.day !== day || e.ts > cutoff);
    if (kept.length !== list.length) this._setPending(kept);
  },
  stationKey() {
    try { return localStorage.getItem(STATION_KEY) || stationKeyInMemory; } catch (e) { return stationKeyInMemory; }
  },
  status() { notify({ type: 'status', ns: Store.ns }); },
  async check() {
    try {
      const { response, data } = await requestJSON('api/health', { cache: 'no-store' }, this.timeoutMs);
      this.on = !!(response.ok && data && data.name === 'skyflick-relay');
      if (!this.on) this.lastError = 'Relay unavailable';
    } catch (e) { this.on = false; this.lastError = 'Relay unavailable'; }
    this.status();
    return this.on;
  },
  async detect() {
    if (Store.ns || typeof document === 'undefined' || !document.querySelector('meta[name="skyflick-relay"]')) return false;
    if (typeof location !== 'undefined') {
      const params = new URLSearchParams(location.search);
      if (params.has('soak') || params.has('capture')) return false;
    }
    this.expected = true;
    this.pending();
    await this.tick();
    if (!this._timer) this._timer = setInterval(() => this.tick(), 10000);
    return this.on;
  },
  async tick() {
    if (this._tick) return this._tick;
    this._tick = (async () => {
      if (await this.check()) { await this.flush(); if (this.on) await this.pull(); }
    })();
    try { await this._tick; } finally { this._tick = null; }
  },
  push(entry) {
    if (!this.expected) return;
    this._setPending([...this.pending(), entry]);
    void this.flush();
  },
  async flush() {
    if (!this.on) return;
    if (this._busy) { this._again = true; return; }
    this._busy = true;
    const ns = Store.ns, done = new Set(), removed = [];
    let error = '', refused = false;
    try {
      const headers = { 'Content-Type': 'application/json' }, key = this.stationKey();
      if (key) headers['X-Station-Key'] = key;
      for (const entry of this.pending()) {
        try {
          const { response, data } = await requestJSON('api/scores', { method: 'POST', headers, body: JSON.stringify(entry) }, this.timeoutMs);
          if (Store.ns !== ns) return;
          if (response.status === 401 || response.status === 403) { refused = true; error = 'Station key required'; break; }
          if (response.status === 410 && data && data.removed === true) { done.add(entry.id); removed.push(entry.id); this.retire(entry.id); continue; }
          if ((response.status === 200 || response.status === 201) && data && data.ok === true) {
            done.add(entry.id); this.confirm(entry, true);
          } else {
            error = 'Score not confirmed (' + response.status + ')';
            if (response.status >= 500 || response.status === 429) { this.on = false; break; }
          }
        } catch (e) { this.on = false; error = 'Relay unavailable'; break; }
      }
      if (Store.ns !== ns) return;
      this.needsKey = refused;
      if (done.size) this._setPending(this.pending().filter(e => !done.has(e.id)));
      if (removed.length) Store.removeMany(removed);
      this.lastError = error;
    } finally {
      this._busy = false;
      this.status();
      if (this._again) { this._again = false; void this.flush(); }
    }
  },
  async pull() {
    if (!this.on) return;
    const ns = Store.ns, day = today(), since = Date.now();
    try {
      const context = this.currentContext();
      const scope = context ? '&sky=' + encodeURIComponent(context.sky) + '&rules=' + encodeURIComponent(context.rules) : '';
      const { response, data } = await requestJSON('api/scores?sync=1&limit=2000&day=' + day + scope, { cache: 'no-store' }, this.timeoutMs);
      if (Store.ns !== ns || today() !== day || contextKey(context) !== contextKey(this.currentContext())) return;
      if (!response.ok || !data || !Array.isArray(data.scores) || !Array.isArray(data.removed)
          || !Number.isSafeInteger(data.count) || data.count < 0 || typeof data.complete !== 'boolean'
          || !Number.isSafeInteger(data.clearedAt) || data.clearedAt < 0) throw new Error('invalid relay snapshot');
      const removed = data.removed.filter(id => typeof id === 'string');
      for (const id of removed) this.retire(id);
      if (removed.length) Store.removeMany(removed);
      if (data.clearedAt > 0) { this.retireDay(day, data.clearedAt); Store.clearDay(day, data.clearedAt); }
      const keep = new Set(this.pending().map(e => e.id));
      const scores = data.scores.filter(entry => wellFormed(entry) && inContext(entry, context) && !this.isRetired(entry));
      Store.sync(day, scores, data.complete, keep, since, data.clearedAt, context);
      for (const entry of scores) this.confirm(entry);
      this.snapshotDay = day; this.snapshotCount = data.count; this.snapshotComplete = data.complete;
      this.on = true;
      if (!this.queued) this.lastError = '';
    } catch (e) { this.on = false; this.lastError = 'Relay unavailable'; }
    this.status();
  },
  listen(fn) {
    if (!this.expected || !('EventSource' in globalThis) || this._events) return;
    const read = ev => { try { return JSON.parse(ev.data); } catch (e) { return null; } };
    const es = this._events = new EventSource('api/events');
    es.addEventListener('open', () => { void this.tick().then(() => fn({ type: 'status' })); });
    es.addEventListener('error', () => { this.on = false; this.lastError = 'Relay connection lost'; fn({ type: 'status' }); });
    es.addEventListener('score', ev => {
      const entry = read(ev);
      if (wellFormed(entry) && !this.isRetired(entry)) { this.confirm(entry); if (Store.merge([entry])) fn({ type: 'score', entry }); }
    });
    es.addEventListener('remove', ev => { const msg = read(ev); if (msg && typeof msg.id === 'string') { this.retire(msg.id); Store.remove(msg.id); fn({ type: 'remove' }); } });
    es.addEventListener('reset', ev => {
      const msg = read(ev);
      if (msg && msg.day && Number.isSafeInteger(msg.clearedAt) && msg.clearedAt > 0) { this.retireDay(msg.day, msg.clearedAt); Store.clearDay(msg.day, msg.clearedAt); fn({ type: 'reset' }); }
    });
  }
};

