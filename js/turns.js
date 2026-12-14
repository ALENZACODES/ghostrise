// Turn log for one play station: what each turn did and how long the station was busy.
// It keeps times, outcomes and the score. No initials are stored here, and nothing leaves this
// browser unless staff export it. The staff screen and the booth title read the summary.
import { today } from './store.js';
import { median } from './rules.js';

const BASE = 'skyflick.v1.turns';
const CAP = 4000;
// saved: initials entered. unnamed: played, initials screen left alone. untouched: started and
// never clicked. no-hits: clicked, popped nothing. hidden/resized: the play surface changed mid-run.
export const OUTCOMES = ['saved', 'unnamed', 'untouched', 'no-hits', 'hidden', 'resized'];
const memory = new Map(); // per storage key: what this tab holds, also when storage is blocked

const whole = v => Number.isSafeInteger(v) && v >= 0;
function wellFormed(t) {
  return !!t && whole(t.at) && t.at > 0 && typeof t.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.day)
    && OUTCOMES.includes(t.out) && whole(t.result) && whole(t.ready) && whole(t.score);
}

function record(key) {
  if (!memory.has(key)) memory.set(key, { list: [], loaded: false, dirty: false, persistent: true });
  return memory.get(key);
}

// Turns this tab could not save outrank an older copy on disk, so they are never re-read away.
function read(key, fresh) {
  const rec = record(key);
  if (rec.dirty || (rec.loaded && !fresh)) return rec;
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    rec.list = Array.isArray(parsed) ? parsed.filter(wellFormed) : [];
    rec.persistent = true;
  } catch (e) {
    if (!rec.loaded) rec.list = [];
    rec.persistent = false;
  }
  rec.loaded = true;
  return rec;
}

const seconds = ms => (ms / 1000).toFixed(1);

export const Turns = {
  ns: '',
  cap: CAP,
  persistent: true,
  _sum: null,
  key() { return BASE + this.ns; },

  // `fresh` re-reads storage: the staff screen uses it to follow the play window.
  all(fresh = false) {
    const rec = read(this.key(), fresh);
    this.persistent = rec.persistent;
    return rec.list;
  },

  // turn: { at, out, result, ready, score, again, repeat }. Times are milliseconds from the start
  // action: `result` until the result screen showed (0 if it never did), `ready` until the station
  // was free for the next person.
  add(turn) {
    const entry = {
      at: turn.at, day: today(new Date(turn.at)), out: turn.out,
      result: Math.max(0, Math.round(turn.result || 0)), ready: Math.max(0, Math.round(turn.ready || 0)),
      score: Math.max(0, Math.round(turn.score || 0)), again: !!turn.again, repeat: !!turn.repeat
    };
    if (!wellFormed(entry)) return null;
    const rec = read(this.key(), false);
    rec.list.push(entry);
    if (rec.list.length > CAP) rec.list = rec.list.slice(-CAP);
    try {
      localStorage.setItem(this.key(), JSON.stringify(rec.list));
      rec.dirty = false; rec.persistent = true;
    } catch (e) {
      rec.dirty = true; rec.persistent = false;
    }
    this.persistent = rec.persistent;
    this._sum = null;
    return entry;
  },

  // Counts and medians for one day. The title screen asks every frame, so an unchanged answer is
  // reused for two seconds.
  summary(day = today(), now = Date.now(), fresh = false) {
    const list = this.all(fresh), tag = this.key() + '|' + day + '|' + list.length;
    if (!fresh && this._sum && this._sum.tag === tag && Math.abs(now - this._sum.at) < 2000) return this._sum.value;
    const turns = list.filter(t => t.day === day);
    const count = out => turns.filter(t => t.out === out).length;
    const played = turns.filter(t => t.out === 'saved' || t.out === 'unnamed');
    const value = {
      started: turns.length, saved: count('saved'), unnamed: count('unnamed'), untouched: count('untouched'),
      noHits: count('no-hits'), hidden: count('hidden'), resized: count('resized'), played: played.length,
      medianReady: median(played.map(t => t.ready)),
      medianResult: median(turns.filter(t => t.result > 0).map(t => t.result)),
      again: turns.filter(t => t.again).length, repeat: turns.filter(t => t.repeat).length,
      lastHour: turns.filter(t => t.at > now - 3600000 && t.at <= now).length
    };
    this._sum = { tag, at: now, value };
    return value;
  },

  csv(day = today()) {
    const rows = [['day', 'start_time', 'outcome', 'seconds_to_result', 'seconds_to_ready', 'score', 'next_turn_from_results', 'same_initials_as_previous']];
    for (const t of this.all(true).filter(t => day === null || t.day === day)) {
      rows.push([t.day, new Date(t.at).toLocaleTimeString('en-GB'), t.out, t.result ? seconds(t.result) : '', seconds(t.ready), t.score, t.again ? 1 : 0, t.repeat ? 1 : 0]);
    }
    return rows.map(row => row.join(',')).join('\r\n');
  },

  clear() {
    const rec = record(this.key());
    rec.list = []; rec.loaded = true; rec.dirty = false;
    try { localStorage.removeItem(this.key()); rec.persistent = true; } catch (e) { rec.persistent = false; }
    this.persistent = rec.persistent;
    this._sum = null;
  }
};

