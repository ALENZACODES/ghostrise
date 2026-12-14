// Second-screen leaderboard. Open board.html in another window on the same machine.
// It hears about new scores, and about the run in progress, over BroadcastChannel and storage events,
// so it needs no server and no Wi-Fi. Served by the booth relay it also gets every station's scores.
import { Store, Relay, onChange, today } from './store.js';
import { BUILD } from './build.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
if (params.has('soak')) Store.ns = '.soak';
const STAFF = params.has('staff'); // board.html?staff adds the tools that change the board
const STAFF_KEY = 'skyflick.staffKey';
const PHASE = ['FLICK', 'TRACK', 'STORM'];
const rows = new Map(); // row elements by score id, kept so a row can slide when the order changes
let flashId = null, flashTimer = null;
let run = null, runTimer = null; // the flight in progress on this machine, if any
let latestId = null, rememberedKey = '';
if (STAFF) { document.body.classList.add('staff'); $('staff-tools').hidden = false; }

// ----- the list -----
function models() {
  const day = today();
  const list = Store.top(day, 10).map((e, i) => ({ id: e.id, rank: i + 1, name: e.name, score: e.score, small: e.acc + '% / ' + (e.rt ? e.rt + ' ms' : '-') }));
  if (!run) return list;
  // The flight in progress gets a row at the place its score would hold right now.
  const rank = Store.rankFor(run.score, day);
  const row = { id: 'live', rank, live: true, name: run.end ? 'LANDED' : 'NOW FLYING', score: run.score, small: run.end ? 'entering initials' : run.phase < 0 ? 'get ready' : PHASE[run.phase] + ' / x' + run.mult };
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
  li.children[3].textContent = m.score.toLocaleString('en-US');
  return li;
}

function paint(list) {
  const el = $('list');
  if (!list.length) {
    rows.clear();
    const li = document.createElement('li');
    li.className = 'empty'; li.textContent = 'No flights yet today. Be the first pilot.';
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

// ----- the card on the right: the flight in progress, or the latest finished one -----
function card() {
  const day = today();
  latestId = null;
  $('remove-latest').disabled = true;
  $('latest').classList.toggle('flying', !!run);
  $('lbarwrap').hidden = !run || run.end;
  if (run) {
    $('ltitle').textContent = run.end ? 'FLIGHT COMPLETE' : 'NOW FLYING';
    $('lname').textContent = '#' + Store.rankFor(run.score, day) + (run.end ? ' TODAY' : ' RIGHT NOW');
    $('lscore').textContent = run.score.toLocaleString('en-US');
    $('lbar').style.width = Math.max(0, Math.min(100, 100 * run.left / run.run)) + '%';
    $('lstats').textContent = run.end ? 'Entering initials' : (run.phase < 0 ? 'Get ready' : PHASE[run.phase]) + ' / ' + Math.ceil(run.left) + ' s left / ' + run.combo + ' combo';
    return;
  }
  $('ltitle').textContent = 'LATEST FLIGHT';
  const l = Store.top(day, Infinity).reduce((a, b) => (!a || b.ts > a.ts ? b : a), null);
  latestId = l ? l.id : null;
  $('remove-latest').disabled = !l;
  $('lname').textContent = l ? l.name + '  #' + Store.rankOf(l) : '---';
  $('lscore').textContent = l ? l.score.toLocaleString('en-US') : '0';
  $('lstats').textContent = l ? l.acc + '% accuracy, ' + (l.rt ? l.rt + ' ms flick' : 'no flick time') + ', x' + l.combo + ' combo' : '';
}

function render() {
  paint(models());
  card();
  const st = Store.dayStats();
  $('runs').textContent = st.runs;
  $('bestrt').textContent = st.bestRt ? st.bestRt + ' ms' : '-';
  $('avgacc').textContent = st.runs ? st.avgAcc + '%' : '-';
  $('date').textContent = "TODAY'S TOP PILOTS  /  " + new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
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
  clearTimeout(runTimer);
  if (msg.off) run = null;
  else if (msg.end) { if (run) { run.end = true; run.score = msg.score; } }
  else run = { score: msg.score, left: msg.left, run: msg.run || 45, phase: msg.phase, combo: msg.combo, mult: msg.mult, end: false };
  // A game window that was closed mid-run must not leave a ghost row behind.
  if (run) runTimer = setTimeout(() => { run = null; render(); }, run.end ? 45000 : 3000);
  render();
}

onChange(msg => {
  if (!msg) return;
  if (msg.type === 'live') { if (msg.ns === Store.ns) onLive(msg); return; }
  if ((msg.type === 'score' || msg.type === 'sync') && msg.ns === Store.ns) {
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
  if (!e || !confirm('Remove ' + e.name + ' ' + e.score.toLocaleString('en-US') + ' from the board?')) return;
  if (await onRelay('id=' + encodeURIComponent(id))) { Store.remove(id); render(); }
}
async function resetDay() {
  if (!confirm('Clear today\'s leaderboard on every screen?')) return;
  if (await onRelay('day=' + today())) {
    if (Relay.expected) await Relay.pull();
    else Store.clearDay();
    render();
  }
}
function exportDay() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([Store.csv()], { type: 'text/csv' }));
    a.download = 'skyflick-' + today() + '.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$('export-day').addEventListener('click', exportDay);
$('clear-day').addEventListener('click', resetDay);
$('remove-latest').addEventListener('click', () => { if (latestId) removeScore(latestId); });
addEventListener('keydown', e => {
  if (e.key === 'e' || e.key === 'E') exportDay();
  if (STAFF && e.key === 'R' && e.shiftKey) resetDay();
});

function footer() {
  let where = Relay.expected ? (Relay.on ? 'Booth relay connected.' : 'Relay unavailable. Showing scores already on this screen.') : 'Scores on this browser. No internet needed while loaded.';
  if (!Store.persistent) where += ' Storage unavailable: keep this window open and export scores.';
  if (Relay.queued) where += ' ' + Relay.queued + ' waiting to upload.';
  if (Relay.needsKey) where += ' Station key needed.';
  if (Relay.lastError) where += ' ' + Relay.lastError;
  $('foot').textContent = (STAFF ? 'STAFF / ' : '') + where + (STAFF ? ' / build ' + BUILD : '');
}

Relay.detect().then(() => {
  footer();
  if (!Relay.expected) return;
  Relay.listen(m => { if (m.type === 'score') flash(m.entry.id); render(); });
});
footer();
setInterval(footer, 1000);
setInterval(render, 30000); // also rolls over at midnight
render();

if ('serviceWorker' in navigator && window.isSecureContext && !params.has('soak')) {
  navigator.serviceWorker.register('sw.js?v=' + encodeURIComponent(BUILD), { type: 'module', updateViaCache: 'none' }).catch(() => {});
}
