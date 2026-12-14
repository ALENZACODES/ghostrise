// Second-screen leaderboard. Open board.html in another window on the same machine.
// It listens for new scores over BroadcastChannel and storage events, so it needs no server and no Wi-Fi.
import { Store, Relay, onChange, today } from './store.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
if (params.has('soak')) Store.ns = '.soak';
let flashId = null;

function render() {
  const list = Store.top(today(), 10);
  $('list').innerHTML = '';
  if (!list.length) {
    const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'No flights yet today. Be the first pilot.'; $('list').appendChild(li);
  }
  list.forEach((e, i) => {
    const li = document.createElement('li');
    if (e.id === flashId) li.className = 'new';
    li.innerHTML = '<b>#' + (i + 1) + '</b><span class="n"></span><span class="s">' + e.score.toLocaleString('en-US') + '</span><small>' + e.acc + '% / ' + (e.rt || '-') + ' ms</small>';
    li.querySelector('.n').textContent = e.name;
    $('list').appendChild(li);
  });
  const st = Store.dayStats();
  $('runs').textContent = st.runs;
  $('bestrt').textContent = st.bestRt ? st.bestRt + ' ms' : '-';
  $('avgacc').textContent = st.runs ? st.avgAcc + '%' : '-';
  const all = Store.all().filter(e => e.day === today()).sort((a, b) => b.ts - a.ts);
  if (all[0]) {
    const l = all[0];
    $('lname').textContent = l.name + '  #' + Store.rankOf(l);
    $('lscore').textContent = l.score.toLocaleString('en-US');
    $('lstats').textContent = l.acc + '% accuracy, ' + (l.rt || '-') + ' ms average, x' + l.combo + ' combo';
  }
  $('date').textContent = "TODAY'S TOP PILOTS  /  " + new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

onChange(msg => {
  if (msg && (msg.type === 'score' || msg.type === 'sync') && msg.ns === Store.ns) { flashId = msg.entry.id; $('latest').classList.remove('pop'); void $('latest').offsetWidth; $('latest').classList.add('pop'); }
  render();
});
addEventListener('keydown', e => {
  if (e.key === 'e' || e.key === 'E') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([Store.csv()], { type: 'text/csv' }));
    a.download = 'skyflick-' + today() + '.csv'; a.click();
  }
  if (e.key === 'R' && e.shiftKey && confirm('Clear today\'s leaderboard?')) { Store.clearDay(); render(); }
});
Relay.detect().then(on => { if (on) { document.querySelector('footer').textContent = 'Live: connected to the booth relay. Staff keys: E export CSV.'; Relay.listen(() => render()); } });
setInterval(render, 30000); // also rolls over at midnight
render();
