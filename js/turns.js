// Turn log for one play station: what each turn did and how long the station was busy.
// It keeps times, outcomes and the score. No initials are stored here, and nothing leaves this
// browser unless staff export it. The staff screen and the booth title read the summary, and the
// day report at the end of this file puts the same counts into plain text for the booth lead.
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

  // The summary plus what a booth lead asks at the end of a day: turns released without a score,
  // what the median turn means for an hour at one station, and how the day was spread by the clock.
  report(day = today(), now = Date.now(), fresh = false) {
    const sum = this.summary(day, now, fresh), hours = new Map();
    for (const t of this.all()) {
      if (t.day !== day) continue;
      const hour = new Date(t.at).getHours();
      hours.set(hour, (hours.get(hour) || 0) + 1);
    }
    const byHour = [...hours].sort((a, b) => a[0] - b[0]).map(([hour, count]) => ({ hour, count }));
    return {
      ...sum,
      released: sum.untouched + sum.noHits + sum.hidden + sum.resized,
      perHour: sum.medianReady ? Math.floor(3600000 / sum.medianReady) : 0,
      byHour, peak: byHour.reduce((a, b) => (!a || b.count > a.count ? b : a), null)
    };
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

// ----- day report -----
// The day in plain text for whoever runs the booth: what the station logged, what the board holds
// and how far the climb got. `turns` is Turns.report(), `flights` the day's scores on one sky and
// rules, `back` and `climb` the readings of those scores from the rules module. The report states
// counts from one browser and draws no conclusions from them.
export function dayReport({ day, sky, rules, build, now = Date.now(), turns, flights = [], back = null, climb = null }) {
  const n = v => Math.round(v).toLocaleString('en-US');
  const s = ms => Math.round(ms / 1000) + ' s';
  const clock = ts => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const hour = h => String(h).padStart(2, '0') + ':00';
  const signed = v => (v > 0 ? '+' : '') + n(v);
  const out = [
    'SKYFLICK day report',
    'Day ' + day + ', sky ' + sky + ', rules ' + rules + ', build ' + build + '.',
    'Written at ' + clock(now) + ' from one browser: the turn log of the play window in this profile and the scores this screen holds.',
    '',
    'TURNS AT THIS STATION',
    'Started: ' + n(turns.started),
    'Played to a result: ' + n(turns.played) + ' (saved with initials ' + n(turns.saved) + ', left unnamed ' + n(turns.unnamed) + ')',
    'Released without a score: ' + n(turns.released) + ' (never touched ' + n(turns.untouched) + ', no cloud popped ' + n(turns.noHits)
      + ', window hidden ' + n(turns.hidden) + ', window resized ' + n(turns.resized) + ')'
  ];
  if (turns.medianReady) {
    out.push('Median turn, from the start action to a free station: ' + s(turns.medianReady));
    out.push('At that pace one station turns over ' + n(turns.perHour) + ' times an hour');
  } else out.push('Median turn: no played turns yet');
  if (turns.medianResult) out.push('Median time to the result screen: ' + s(turns.medianResult));
  if (turns.peak) out.push('Busiest hour: ' + hour(turns.peak.hour) + ' with ' + n(turns.peak.count) + (turns.peak.count === 1 ? ' turn' : ' turns'));
  if (turns.byHour.length) out.push('Turns by hour: ' + turns.byHour.map(h => hour(h.hour) + ' ' + n(h.count)).join(', '));
  out.push('Next turn started straight from the results screen: ' + n(turns.again));
  out.push('Same initials as the save before: ' + n(turns.repeat) + ' (a hint of a replay, not proof)');

  out.push('', 'SCORES ON THIS SKY AND RULES', 'Flights on the board: ' + n(flights.length));
  if (flights.length) {
    const scores = flights.map(e => e.score);
    out.push('Best score: ' + n(Math.max(...scores)) + '. Median score: ' + n(median(scores)) + '.');
  }
  if (back) {
    out.push('Initials with more than one flight: ' + n(back.initials) + (back.initials ? ' (' + n(back.flights) + ' flights)' : ''));
    if (back.initials) {
      out.push('Latest flight beat the first: ' + n(back.improved) + ' of ' + n(back.initials));
      out.push('Median change in score, first flight to latest: ' + signed(back.medianScore));
      if (back.timed) out.push('Median change in flick time, first flight to latest: ' + signed(back.medianFlick) + ' ms (' + n(back.timed) + ' with a timed flick both times)');
      out.push('Initials are not identity: two people can share them.');
    }
  }
  if (climb) {
    out.push('', 'THE CLIMB', 'Altitude: ' + n(climb.total));
    out.push('Layers reached: ' + n(climb.layer) + (climb.breakers.length ? ' (' + climb.breakers.map(b => b.name + ' ' + clock(b.ts) + ' ' + b.pilot).join(', ') + ')' : ''));
    out.push('Next layer: ' + climb.nextName + ' at ' + n(climb.next));
  }
  out.push('', 'These are counts from this browser. They show what happened at the station, not why.');
  return out.join('\r\n');
}
