// Second-screen leaderboard. Open board.html in another window on the same machine.
// It hears about new scores, and about the run in progress, over BroadcastChannel and storage events,
// so it needs no server and no Wi-Fi. Served by the booth relay it also gets every station's scores.
// Beside the ranking it shows the climb: one altitude that every saved flight of the day adds to.
import { Store, Relay, onChange, today } from './store.js';
import { Turns, dayReport } from './turns.js';
import { qrMatrix } from './qr.js';
import { ANON, cleanSky, RULESET, climbOf, returning } from './rules.js';
import { BUILD, HOME } from './build.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
if (params.has('soak')) { Store.ns = '.soak'; Turns.ns = '.soak'; }
const STAFF = params.has('staff'); // board.html?staff adds the tools that change the board
const NO_QR = params.has('noqr');  // board.html?noqr hides the warm-up code
const SKY = cleanSky(params.get('sky')); // only when the stations were opened with the same &sky=
const context = () => ({ sky: SKY || today(), rules: RULESET });
const matches = entry => !!entry && entry.sky === context().sky && entry.rules === RULESET
  && (!entry.day || entry.day === today());
Relay.context = context;
const STAFF_KEY = 'skyflick.staffKey';
const PHASE = ['FLICK', 'TRACK', 'STORM'];
const rows = new Map(); // row elements by score id, kept so a row can slide when the order changes
const num = v => v.toLocaleString('en-US');
let flashId = null, flashTimer = null;
let run = null, runTimer = null; // the flight in progress on this machine, if any
let latestId = null, rememberedKey = '', qrLink = '';
let seenLayer = null, upTimer = null; // the climb's layer at the last render, to notice a new one
if (STAFF) { document.body.classList.add('staff'); $('staff-tools').hidden = false; $('turns').hidden = false; }

// ----- the list -----
// A run that is racing today's ghosts sits where its pace would finish, so its row moves both ways.
function liveRank(day) {
  const onPace = !run.end && run.place > 0;
  return { onPace, rank: onPace ? Math.min(run.place, Store.countDay(day, context()) + 1) : Store.rankFor(run.score, day, context()) };
}
function models() {
  const day = today();
  const list = Store.top(day, 10, context()).map((e, i) => ({ id: e.id, rank: i + 1, name: e.name, score: e.score, small: e.acc + '% / ' + (e.rt ? e.rt + ' ms' : '-') }));
  if (!run) return list;
  const { onPace, rank } = liveRank(day);
  const small = run.end ? 'entering initials' : run.phase < 0 ? 'get ready' : (onPace ? 'on pace / ' : '') + PHASE[run.phase] + ' / x' + run.mult;
  const row = { id: 'live', rank, live: true, name: run.end ? 'LANDED' : 'NOW FLYING', score: run.score, small };
  if (rank <= 10) {
    list.splice(rank - 1, 0, row);
    for (let i = rank; i < list.length; i++) list[i].rank = i + 1;
    list.length = Math.min(list.length, 10);
  } else {
    list.length = Math.min(list.length, 9);
    list.push(row);
  }
  return list;
}

function rowFor(m) {
  let li = rows.get(m.id);
  if (!li) {
    li = document.createElement('li');
    li.dataset.id = m.id;
    li.innerHTML = '<b></b><span class="n"></span><small></small><span class="s"></span>';
    if (STAFF && !m.live) {
      const x = document.createElement('button');
      x.className = 'x'; x.type = 'button'; x.textContent = 'remove';
      x.addEventListener('click', () => removeScore(m.id));
      li.appendChild(x);
    }
    rows.set(m.id, li);
  }
  const cls = (m.live ? 'live' : '') + (m.id === flashId ? ' new' : '');
  if (li.className !== cls) li.className = cls;
  li.children[0].textContent = '#' + m.rank;
  li.children[1].textContent = m.name;
  li.children[2].textContent = m.small;
  li.children[3].textContent = num(m.score);
  return li;
}

function paint(list) {
  const el = $('list');
  if (!list.length) {
    rows.clear();
    const li = document.createElement('li');
    li.className = 'empty'; li.textContent = 'No flights on this sky today. Be the first pilot.';
    el.replaceChildren(li);
    return;
  }
  const was = new Map();
  for (const li of el.children) if (li.dataset.id) was.set(li.dataset.id, li.getBoundingClientRect().top);
  const next = list.map(rowFor);
  const sameOrder = el.children.length === next.length && next.every((li, i) => el.children[i] === li);
  if (sameOrder) return; // only the numbers changed
  el.replaceChildren(...next);
  for (const id of [...rows.keys()]) if (!list.some(m => m.id === id)) rows.delete(id);
  for (const li of next) { // slide each row from where it was to where it is now
    const top = was.get(li.dataset.id);
    if (top === undefined) continue;
    const dy = top - li.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) continue;
    li.style.transition = 'none'; li.style.transform = 'translateY(' + dy + 'px)';
    li.getBoundingClientRect();
    li.style.transition = 'transform .35s cubic-bezier(.2,.8,.2,1)'; li.style.transform = '';
  }
}

// ----- the card on the right: the flight in progress and its chase, or the latest finished one -----
function card() {
  const day = today();
  latestId = null;
  $('remove-latest').disabled = true;
  $('latest').classList.toggle('flying', !!run);
  $('lbarwrap').hidden = !run || run.end;
  const chasing = !!run && !run.end && !!run.rival;
  $('chase').hidden = !chasing;
  if (run) {
    const { onPace, rank } = liveRank(day);
    $('ltitle').textContent = run.end ? 'FLIGHT COMPLETE' : 'NOW FLYING';
    $('lname').textContent = run.end ? '#' + num(rank) + ' TODAY' : onPace ? 'ON PACE FOR #' + num(rank) : chasing ? (run.ahead ? 'AHEAD OF ' : 'BEHIND ') + run.rival : '#' + num(rank) + ' RIGHT NOW';
    $('lscore').textContent = num(run.score);
    $('lbar').style.width = Math.max(0, Math.min(100, 100 * run.left / run.run)) + '%';
    let stats = run.end ? 'Entering initials' : (run.phase < 0 ? 'Get ready' : PHASE[run.phase]) + ' / ' + Math.ceil(run.left) + ' s left / ' + run.combo + ' combo';
    if (chasing) {
      // Two lanes: the rival's score at this moment of its own run, and the pilot's score now.
      const rivalAt = Math.max(0, run.ahead ? run.score - run.gap : run.score + run.gap), longest = Math.max(1, rivalAt, run.score);
      $('cname').textContent = run.rival + (run.model ? ' (MODEL)' : '');
      $('cbar').style.width = (100 * rivalAt / longest) + '%';
      $('ybar').style.width = (100 * run.score / longest) + '%';
      if (onPace) stats = num(run.gap) + (run.ahead ? ' clear of ' : ' behind ') + run.rival + ' / ' + Math.ceil(run.left) + ' s left';
    }
    $('lstats').textContent = (chasing && run.model ? 'Model pace / ' : '') + stats;
    return;
  }
  $('ltitle').textContent = 'LATEST FLIGHT';
  const l = Store.top(day, Infinity, context()).reduce((a, b) => (!a || b.ts > a.ts ? b : a), null);
  latestId = l ? l.id : null;
  $('remove-latest').disabled = !l;
  $('lname').textContent = l ? l.name + '  #' + Store.rankOf(l) : '---';
  $('lscore').textContent = l ? num(l.score) : '0';
  $('lstats').textContent = l ? l.acc + '% accuracy, ' + (l.rt ? l.rt + ' ms flick' : 'no flick time') + ', x' + l.combo + ' combo' : '';
}

// ----- the climb: every saved flight on this sky lifts one shared altitude -----
// The bar runs from the layer already reached to the next one. Mint is what the day has banked.
// A flight in the air, or landed and still entering initials, is a pink segment on top: the line
// can see a layer coming before the score is saved. Nothing is stored for it; the numbers are read
// from the scores on this screen.
const pilot = name => (name === ANON ? 'an unnamed pilot' : name);
const clock = ts => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function climb() {
  const c = climbOf(Store.top(today(), Infinity, context()));
  const flying = run ? Math.max(0, run.score) : 0;
  $('alt').textContent = num(c.total);
  $('altfrom').textContent = c.name + ' ' + num(c.floor);
  $('altnext').textContent = c.nextName + ' ' + num(c.next);
  $('altbar').style.width = (100 * c.part) + '%';
  $('altlive').style.width = (100 * Math.min(flying, c.toNext) / (c.next - c.floor)) + '%';
  const last = c.breakers[c.breakers.length - 1];
  let note = last ? last.name + ' reached at ' + clock(last.ts) + ' by ' + pilot(last.pilot) + '.' : 'Every point from every pilot lifts the booth.';
  if (flying > 0) {
    // At capacity the save can evict a score, including one in this climb. The live segment is a
    // preview; the saved list determines the actual lift and whether a layer was reached.
    note = Store.all().length >= Store.cap ? 'At score limit: lift is a preview until saved.'
      : flying >= c.toNext ? 'This flight is on course for ' + c.nextName + '.'
      : '+' + num(flying) + ' in flight. ' + num(c.toNext - flying) + ' to ' + c.nextName + '.';
  }
  $('altnote').textContent = note;
  const box = $('climb');
  box.classList.toggle('lifting', flying > 0);
  if (seenLayer !== null && c.layer > seenLayer) { // a new layer: the card pulses for a few seconds
    box.classList.remove('up'); void box.offsetWidth; box.classList.add('up');
    clearTimeout(upTimer);
    upTimer = setTimeout(() => $('climb').classList.remove('up'), 6000);
  }
  seenLayer = c.layer;
}

// ----- warm-up code: this sky on a phone, with the best score as a model pace -----
// The link carries the sky and the best score only, which keeps the code coarse enough to scan
// from the line. The phone needs its own connection; the booth does not.
function warmUp() {
  const box = $('home');
  if (STAFF || NO_QR) { box.hidden = true; return; }
  const ace = Store.top(today(), 1, context())[0];
  const link = HOME + '?sky=' + context().sky + '&rules=' + RULESET + (ace ? '&beat=' + ace.score + (ace.name === ANON ? '' : '&by=' + ace.name) : '');
  $('hometext').textContent = ace ? 'Scan to chase today\'s top score on your phone. Same sky, model pace.' : 'Scan to try this sky on your phone before your turn.';
  if (link === qrLink) return;
  qrLink = link;
  const grid = qrMatrix(link, 'L');
  box.hidden = !grid;
  if (!grid) return;
  const cv = $('qr'), unit = 8, n = grid.length, size = (n + 8) * unit;
  cv.width = size; cv.height = size;
  const c = cv.getContext('2d');
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, size, size);
  c.fillStyle = '#0b1033';
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (grid[r][col]) c.fillRect((col + 4) * unit, (r + 4) * unit, unit, unit);
}

// ----- staff: what the play window on this PC has logged today -----
function turnLog() {
  if (!STAFF) return;
  const t = Turns.report(today(), Date.now(), true);
  $('tcount').textContent = num(t.started);
  $('tmedian').textContent = t.medianReady ? Math.round(t.medianReady / 1000) + ' s' : '-';
  $('thour').textContent = num(t.lastHour);
  $('trate').textContent = t.perHour ? num(t.perHour) : '-';
  $('tagain').textContent = num(t.again);
  $('tfree').textContent = num(t.released);
  footer();
}
// The same numbers, the board's scores and the climb as plain text for the event recap.
function reportText() {
  const flights = Store.top(today(), Infinity, context());
  const turns = Turns.report(today(), Date.now(), true);
  return dayReport({
    day: today(), ...context(), build: BUILD, now: Date.now(),
    turns, flights, back: returning(flights), climb: climbOf(flights),
    turnCap: Turns.cap, scoreCap: Store.cap, turnsPersistent: Turns.persistent
  });
}

function render() {
  if (run && !matches(run)) { run = null; clearTimeout(runTimer); }
  paint(models());
  card();
  climb();
  warmUp();
  const st = Store.dayStats(today(), context());
  $('runs').textContent = st.runs;
  const runsWord = $('runsword'); if (runsWord) runsWord.textContent = st.runs === 1 ? 'flight' : 'flights';
  $('bestrt').textContent = st.bestRt ? st.bestRt + ' ms' : '-';
  $('date').textContent = "TODAY'S TOP PILOTS  /  SKY " + context().sky;
  footer();
}

function flash(id) {
  flashId = id;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { flashId = null; render(); }, 4000);
  const c = $('latest');
  c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
}

function onLive(msg) {
  // A challenge or a second named sky must not interrupt this board's local race.
  if (!matches(msg)) return;
  clearTimeout(runTimer);
  if (msg.off) run = null;
  else if (msg.end) { if (run) { run.end = true; run.score = msg.score; } }
  else {
    run = {
      sky: msg.sky, rules: msg.rules, day: msg.day || today(), model: !!msg.model,
      score: msg.score, left: msg.left, run: msg.run || 45, phase: msg.phase, combo: msg.combo, mult: msg.mult, end: false,
      place: Number.isSafeInteger(msg.place) ? msg.place : 0, rival: typeof msg.rival === 'string' ? msg.rival.slice(0, 8) : '',
      ahead: !!msg.ahead, gap: Number.isFinite(msg.gap) ? Math.max(0, Math.round(msg.gap)) : 0
    };
  }
  // A game window that was closed mid-run must not leave a ghost row behind.
  if (run) runTimer = setTimeout(() => { run = null; render(); }, run.end ? 45000 : 3000);
  render();
}

onChange(msg => {
  if (!msg) return;
  if (msg.type === 'live') { if (msg.ns === Store.ns) onLive(msg); return; }
  if ((msg.type === 'score' || msg.type === 'sync') && msg.ns === Store.ns && matches(msg.entry)) {
    if (msg.type === 'score') { run = null; clearTimeout(runTimer); } // the flight has landed on the board
    flash(msg.entry.id);
  }
  render();
});

// ----- staff tools -----
function staffKey() {
  let key = rememberedKey;
  try { key = key || sessionStorage.getItem(STAFF_KEY); } catch (e) { /* use the key for this window */ }
  if (!key) {
    key = prompt('Staff key for the booth relay');
    if (key) { rememberedKey = key; try { sessionStorage.setItem(STAFF_KEY, key); } catch (e) { /* this window only */ } }
  }
  return key;
}
// With a relay, the relay's copy is the one that counts: change it there first.
async function onRelay(query) {
  if (!Relay.expected) return true;
  if (!Relay.on) { alert('The booth relay is not answering. Nothing was changed.'); return false; }
  const key = staffKey();
  if (!key) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const r = await fetch('api/scores?' + query, { method: 'DELETE', headers: { 'X-Staff-Key': key }, signal: controller.signal });
    if (r.ok) return true;
    rememberedKey = '';
    try { sessionStorage.removeItem(STAFF_KEY); } catch (e) { /* no stored key to clear */ }
    alert(r.status === 403 ? 'The relay did not accept that staff key.' : 'The relay could not do that (' + r.status + ').');
  } catch (e) { alert('No confirmation from the relay. Check the board before retrying.'); }
  finally { clearTimeout(timer); }
  return false;
}
async function removeScore(id) {
  const e = Store.all().find(x => x.id === id);
  if (!e || !confirm('Remove ' + e.name + ' ' + num(e.score) + ' from the board?')) return;
  if (await onRelay('id=' + encodeURIComponent(id))) { Store.remove(id); render(); }
}
async function resetDay() {
  if (!confirm('Clear ALL skies and rules versions for today on every screen? Export CSV first if you need these scores.')) return;
  if (await onRelay('day=' + today())) {
    if (Relay.expected) await Relay.pull();
    else Store.clearDay();
    render();
  }
}
function download(name, text, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function exportDay() { download('ghostrise-' + today() + '.csv', Store.csv()); }
function exportTurns() { download('ghostrise-turns-' + today() + '.csv', Turns.csv()); }
function exportReport() { download('ghostrise-day-report-' + today() + '.txt', reportText(), 'text/plain'); }
$('export-day').addEventListener('click', exportDay);
$('export-turns').addEventListener('click', exportTurns);
$('export-report').addEventListener('click', exportReport);
$('clear-day').addEventListener('click', resetDay);
$('remove-latest').addEventListener('click', () => { if (latestId) removeScore(latestId); });
addEventListener('keydown', e => {
  if (e.key === 'e' || e.key === 'E') exportDay();
  if (STAFF && e.key === 'R' && e.shiftKey) resetDay();
});

function footer() {
  let where = Relay.expected ? (Relay.on ? 'Booth relay connected.' : 'Relay unavailable. Showing scores already on this screen.') : 'Scores on this browser. No internet needed while loaded.';
  if (!Store.persistent) where += ' Storage unavailable: keep this window open and export scores.';
  if (STAFF && !Turns.persistent) where += ' Turn storage unavailable in this window: report may be incomplete.';
  if (Relay.queued) where += ' ' + Relay.queued + ' waiting to upload.';
  if (Relay.needsKey) where += ' Station key needed.';
  if (Relay.lastError) where += ' ' + Relay.lastError;
  $('foot').textContent = (STAFF ? 'STAFF / ' : '') + where + (STAFF ? ' / build ' + BUILD + ' / rules ' + RULESET : '');
}

Relay.detect().then(() => {
  footer();
  if (!Relay.expected) return;
  Relay.listen(m => { if (m.type === 'score' && matches(m.entry)) flash(m.entry.id); render(); });
});
footer();
setInterval(footer, 1000);
setInterval(turnLog, 5000);
setInterval(render, 30000); // also rolls over at midnight
render();
turnLog();

if ('serviceWorker' in navigator && window.isSecureContext && !params.has('soak')) {
  navigator.serviceWorker.register('sw.js?v=' + encodeURIComponent(BUILD), { type: 'module', updateViaCache: 'none' }).catch(() => {});
}

