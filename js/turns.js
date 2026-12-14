// Turn log for one play station: what each turn did and how long the station was busy.
// It keeps times, outcomes and the score. No initials are stored here, and nothing leaves this
// browser unless staff export it. The staff screen and the booth title read the summary, and the
// day report at the end of this file puts the same counts into plain text for the booth lead.
import { today } from './store.js';
import { median } from './rules.js';

const BASE = 'skyflick.v1.turns';
const CAP = 4000;
// saved: SAVE SCORE confirmed, including blank or filtered initials. unnamed: saved after the
// initials screen was left idle. untouched: started and never clicked. no-hits: clicked, popped
// nothing. hidden/resized: the play surface changed mid-run. A turn is added only at handoff.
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

  // Counts and medians of closed turns for one day, across all skies and rules in this profile.
  // The title screen asks every frame, so an unchanged answer is reused for two seconds.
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

  // The summary plus released turns and starts by clock hour. perHour estimates continuous play
  // from the median played turn; it excludes gaps between turns and is not observed throughput.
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
// rules, `back` and `climb` the readings of those scores from the rules module. The two sections
// have different scopes. The caller supplies storage limits and this window's turn-storage state.
export function dayReport({ day, sky, rules, build, now = Date.now(), turns, flights = [], back = null, climb = null,
  turnCap = CAP, scoreCap = null, turnsPersistent = true }) {
  const n = v => Math.round(v).toLocaleString('en-US');
  const s = ms => Math.round(ms / 1000) + ' s';
  const clock = ts => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const hour = h => String(h).padStart(2, '0') + ':00';
  const signed = v => (v > 0 ? '+' : '') + n(v);
  const out = [
    'GHOSTRISE day report',
    'Day ' + day + ', sky ' + sky + ', rules ' + rules + ', build ' + build + '.',
    'Written at ' + clock(now) + ' from one browser: the turn log of the play window in this profile and the scores this screen holds.',
    '',
    'TURNS LOGGED AT THIS STATION',
    'Scope: completed turns for this date across all skies and rules versions in this browser profile.',
    'A turn is logged at handoff or return to the title. Active turns and results awaiting handoff are absent.',
    'Unsaved turns in another window are not available to this report.',
    'Turn retention limit: ' + n(turnCap) + ' records across all dates. Counts describe the retained log.'
  ];
  if (!turnsPersistent) out.push('Turn storage warning: this window could not read or save the turn log. These counts may be stale or incomplete.');
  out.push(
    'Logged turns: ' + n(turns.started),
    'Played to a result: ' + n(turns.played) + ' (confirmed ' + n(turns.saved) + ', saved after idle ' + n(turns.unnamed) + ')',
    'Confirmed saves can have blank or filtered initials.',
    'Released without a score: ' + n(turns.released) + ' (never touched ' + n(turns.untouched) + ', no cloud popped ' + n(turns.noHits)
      + ', window hidden ' + n(turns.hidden) + ', window resized ' + n(turns.resized) + ')'
  );
  if (turns.medianReady) {
    out.push('Median played turn, from the start action to a free station: ' + s(turns.medianReady));
    out.push('Pace estimate: ' + n(turns.perHour) + ' played turns per hour, assuming no gap between turns.');
    out.push('The estimate uses completed played turns only and excludes released turns and idle gaps.');
  } else out.push('Median played turn: no completed played turns yet');
  if (turns.medianResult) out.push('Median time to the result screen: ' + s(turns.medianResult));
  out.push('Logged turns starting in the last 60 minutes: ' + n(turns.lastHour));
  if (turns.peak) out.push('Busiest logged start hour: ' + hour(turns.peak.hour) + ' with ' + n(turns.peak.count) + (turns.peak.count === 1 ? ' turn' : ' turns'));
  if (turns.byHour.length) out.push('Turns by start hour: ' + turns.byHour.map(h => hour(h.hour) + ' ' + n(h.count)).join(', '));
  out.push('Next turn started straight from the results screen: ' + n(turns.again));
  out.push('Same initials as the save before: ' + n(turns.repeat) + ' (a hint of a replay, not proof)');

  out.push('', 'SCORES RETAINED ON THIS SKY AND RULES',
    'Scope: this date, sky ' + sky + ' and rules ' + rules + '. Scores can include other stations synchronized through the relay.');
  if (scoreCap !== null) out.push('Board retention limit: ' + n(scoreCap) + ' records across all dates, skies and rules.');
  out.push('Flights, comparisons and the climb use this retained subset. Removed or evicted scores are absent.',
    'Flights on the board: ' + n(flights.length));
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
      out.push('Compatible runs may come from different devices; these comparisons do not measure training gains.');
    }
  }
  if (climb) {
    out.push('', 'THE CLIMB', 'Altitude: ' + n(climb.total));
    out.push('Layers reached: ' + n(climb.layer) + (climb.breakers.length ? ' (' + climb.breakers.map(b => b.name + ' ' + clock(b.ts) + ' ' + b.pilot).join(', ') + ')' : ''));
    out.push('Next layer: ' + climb.nextName + ' at ' + n(climb.next));
  }
  out.push('', 'These counts describe the retained records available to this browser.');
  return out.join('\r\n');
}
