"""Browser checks for the booth loop: what happens between one fan and the next.

Needs Python 3, `pip install playwright` and Chrome (set CHROME to its path if it is not found).
Serve the repo first, for example:   python3 -m http.server 8000 --bind 127.0.0.1
Then:                                python3 tools/booth_checks.py http://127.0.0.1:8000
Optional second argument: the address of a running booth relay (http://127.0.0.1:8090) to also
check a relay-fed leaderboard screen and a station that loses the relay. Set GHOSTRISE_STAFF_KEY to
the relay's staff key to include the checks that remove scores (they clear that relay's day).

The game is driven with a stepped clock, so a 45-second run takes well under a minute and every
click lands on an exact frame. Scores made here stay in the test browser profile.
"""
import datetime
import json
import os
import sys
import time
import urllib.parse
import urllib.request

from playwright.sync_api import sync_playwright

BASE = sys.argv[1].rstrip('/')
RELAY = sys.argv[2].rstrip('/') if len(sys.argv) > 2 else None
CHROME = os.environ.get('CHROME')
W, H = 1280, 720
results = []

STATE = """() => { const k = window.__ghostrise, g = k.g; return { state: k.state, stateT: k.stateT, initials: k.initials,
  last: k.lastEntry ? { name: k.lastEntry.name, score: k.lastEntry.score, rt: k.lastEntry.rt, bestRt: k.lastEntry.bestRt, pace: k.lastEntry.pace || '', sky: k.lastEntry.sky, rules: k.lastEntry.rules } : null,
  saved: k.Store.all().length, buttons: k.buttons, sky: k.sky, link: k.link, race: k.race, report: k.report,
  climb: k.climb ? { gain: k.climb.gain, broke: k.climb.broke, total: k.climb.to.total } : null, since: k.since,
  turns: k.Turns.all().map(t => t.out),
  g: g ? { t: g.t, score: g.score, combo: g.combo, hits: g.hits, shots: g.shots, stormHits: g.stormHits, flick: g.flick.slice(-3), phase: g.phase,
    mode: g.mode, field: g.field.length, place: g.race ? g.race.place : 0,
    targets: g.targets.map(o => ({ kind: o.kind, x: o.x, y: o.y, r: o.r, born: o.born, life: o.life })) } : null }; }"""
first_cloud = {}  # where the first cloud of a run appeared, to compare between runs


def ok(name, cond, detail=''):
    results.append(bool(cond))
    print(('PASS ' if cond else 'FAIL ') + name + (('  [' + str(detail) + ']') if detail != '' and not cond else ''), flush=True)


def launch(p):
    if CHROME:
        return p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    for path in ('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'):
        if os.path.exists(path):
            return p.chromium.launch(executable_path=path, args=['--no-sandbox'])
    return p.chromium.launch(channel='chrome')


class Game:
    """One game page on a stepped clock."""

    def __init__(self, ctx, query):
        self.page = ctx.new_page()
        self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.clock.install(time=datetime.datetime(2026, 12, 14, 10, 0, 0))
        self.page.goto(BASE + '/index.html' + query)
        self.page.clock.pause_at(datetime.datetime(2026, 12, 14, 10, 0, 2))
        self.run(500)

    def st(self):
        return self.page.evaluate(STATE)

    def run(self, ms):
        self.page.clock.run_for(ms)

    def click(self, x, y):
        self.page.mouse.click(x, y)

    def press(self, label, fx=0.5, fy=0.5):
        b = next((b for b in self.st()['buttons'] if b['label'] == label), None)
        if b is None:
            return None
        pt = (b['x'] + b['w'] * fx, b['y'] + b['h'] * fy)
        self.click(*pt)
        return pt

    def start(self):
        self.click(W / 2, H * 0.43)
        self.run(2500)  # countdown

    def until(self, pred, limit_s=80, step=500):
        t = 0
        while t < limit_s * 1000:
            s = self.st()
            if pred(s):
                return s
            self.run(step)
            t += step
        return self.st()

    def pop(self, n, gap=330):
        for _ in range(n):
            s = self.st()
            puffs = sorted([o for o in s['g']['targets'] if o['kind'] == 'puff'], key=lambda o: o['born']) if s['g'] else []
            if puffs:
                self.click(puffs[0]['x'], puffs[0]['y'])
            self.run(gap)


def run_a(g):
    """A full run that probes the rules on the way, then the initials and results screens."""
    s = g.st()
    ok('booth title has no sound button for fans to switch off', not any(b['label'].startswith('SND') for b in s['buttons']), s['buttons'])
    g.start()
    began = g.page.evaluate('performance.now()')
    s = g.st()
    ok('on an empty board the first flight races the host pace', s['g']['mode'] == 'house' and s['g']['field'] == 1, (s['g']['mode'], s['g']['field']))
    first = [o for o in s['g']['targets'] if o['kind'] == 'puff']
    first_cloud['a'] = (round(first[0]['x']), round(first[0]['y'])) if first else None
    place_before_three = None
    comet_seen = False
    combo_before_exit = None
    comet_checked = slow_checked = edge_checked = arm_checked = body_checked = False
    while True:
        s = g.st()
        if s['state'] != 'play':
            break
        gg = s['g']
        t = gg['t']
        if t < 2.9:
            place_before_three = gg['place']
        comets = [o for o in gg['targets'] if o['kind'] == 'comet']
        storms = [o for o in gg['targets'] if o['kind'] == 'storm']
        puffs = sorted([o for o in gg['targets'] if o['kind'] == 'puff'], key=lambda o: o['born'])

        # 1. the first comet is left alone: the combo must survive it
        if t < 15:
            if comets:
                comet_seen = True
                combo_before_exit = gg['combo']
            elif comet_seen and not comet_checked:
                comet_checked = True
                ok('a comet that gets away does not break the combo', gg['combo'] >= combo_before_exit and gg['combo'] > 0, (combo_before_exit, gg['combo']))

        # 2. second comet: grab it, then pop a fresh cloud 320 ms after it appears, inside the slow motion
        if not slow_checked and 20 < t < 30 and comets and 150 < comets[0]['x'] < W - 150 and puffs:
            g.click(comets[0]['x'], comets[0]['y'])
            g.run(16)
            a = sorted([o for o in g.st()['g']['targets'] if o['kind'] == 'puff'], key=lambda o: o['born'])
            g.click(a[0]['x'], a[0]['y'])
            g.run(16)
            m = g.st()['g']
            newest = max([o for o in m['targets'] if o['kind'] == 'puff'], key=lambda o: o['born'])
            hits = m['hits']
            score = m['score']
            g.run(304)
            n = g.st()['g']
            same = [o for o in n['targets'] if o['kind'] == 'puff' and abs(o['born'] - newest['born']) < 1e-9]
            if same:
                g.click(same[0]['x'], same[0]['y'])
                z = g.st()['g']
                gained = z['score'] - score
                # 320 ms real time at x-something scores well under the 200 ms maximum; the old game-time
                # measurement (about 106 ms) would have paid the maximum
                slow_checked = True
                ok('slow motion does not shorten a reaction: 320 ms scores as 320 ms', z['hits'] == hits + 1 and gained < 300 * 4 * 0.93, gained)
            continue

        # 3. storms: one that has just appeared, one clicked just outside its body, one clicked on it
        if t > 30.5 and not (arm_checked and edge_checked and body_checked):
            def clear(o, px, py):
                return all(((q['x'] - px) ** 2 + (q['y'] - py) ** 2) ** 0.5 > q['r'] * 1.4 for q in gg['targets'] if q is not o)
            young = [o for o in storms if t - o['born'] < 0.2 and clear(o, o['x'], o['y'])]
            armed = [o for o in storms if t - o['born'] > 0.4 and o['life'] > 0.3]
            before, sc = gg['stormHits'], gg['score']
            if not arm_checked and young:
                g.click(young[0]['x'], young[0]['y'])
                arm_checked = True
                ok('a storm that is still fading in cannot be hit', g.st()['g']['stormHits'] == before)
            elif arm_checked and not edge_checked and armed and 0 < armed[0]['x'] + armed[0]['r'] * 1.08 < W and clear(armed[0], armed[0]['x'] + armed[0]['r'] * 1.08, armed[0]['y']):
                g.click(armed[0]['x'] + armed[0]['r'] * 1.08, armed[0]['y'])
                edge_checked = True
                ok('a click just outside a storm is a miss, not a storm hit', g.st()['g']['stormHits'] == before)
            elif edge_checked and not body_checked and armed and clear(armed[0], armed[0]['x'], armed[0]['y']):
                g.click(armed[0]['x'], armed[0]['y'])
                z = g.st()['g']
                body_checked = True
                ok('a click on a storm costs 300 points and the combo', z['stormHits'] == before + 1 and z['combo'] == 0 and z['score'] == max(0, sc - 300))
            elif puffs and t - puffs[0]['born'] > 0.3:
                g.click(puffs[0]['x'], puffs[0]['y'])  # keep playing while waiting for the right storm
            g.run(100)  # small steps, so a new storm is seen while it is still fading in
            continue

        if puffs and t - puffs[0]['born'] > 0.05:
            g.click(puffs[0]['x'], puffs[0]['y'])
        g.run(330)
    ok('the rule probes all ran', comet_checked and slow_checked and arm_checked and edge_checked and body_checked,
       dict(comet=comet_checked, slow=slow_checked, arm=arm_checked, edge=edge_checked, body=body_checked))
    elapsed = g.page.evaluate('performance.now()') - began
    ok('a comet effect does not extend the 45-second run', 44700 <= elapsed <= 45350, elapsed)

    # ----- initials screen -----
    s = g.st()
    ok('a played run ends on the initials screen', s['state'] == 'entry', s['state'])
    ok('the initials start empty', s['initials'].strip() == '', repr(s['initials']))
    g.run(100)
    g.press('SAVE SCORE')
    ok('the last click of a run cannot save the score by accident', g.st()['state'] == 'entry')
    g.run(700)
    for key in 'ass':
        g.page.keyboard.press(key)
        g.run(40)
    ok('typed initials show up', g.st()['initials'] == 'ASS', g.st()['initials'])
    for label in ('DEL', 'DEL', 'DEL', 'A', 'S', 'S'):
        g.press(label)
        g.run(40)
    ok('the on-screen keys fill the initials in three taps', g.st()['initials'] == 'ASS', g.st()['initials'])
    spot = g.press('SAVE SCORE', 0.3, 0.2)
    s = g.st()
    ok('a blocked word is saved as ???', s['state'] == 'results' and s['last'] and s['last']['name'] == '???', s['last'])
    g.run(150)
    g.click(*spot)
    g.press('NEXT PILOT')
    ok('a double-click on SAVE SCORE does not skip the results', g.st()['state'] == 'results')
    s = g.st()
    last = s['last']
    ok('flick time follows the scripted click interval and display filter', last and 200 <= last['rt'] <= 500 and last['bestRt'] >= 120, last)

    # ----- what the run leaves behind for the race, the report and the trip home -----
    pace = last['pace'].split('.') if last else []
    ok('a saved run keeps its pace: fifteen samples that end on the score', len(pace) == 15 and int(pace[-1], 36) == last['score'] and 0 < int(pace[0], 36) < last['score'], last)
    ok('no place is called in the first three seconds', place_before_three == 0, place_before_three)
    rep = s['report'] or {}
    ok('the results carry a flight report: one line for each phase and a tip',
       all(1 <= (rep.get(k) or {}).get('pips', 0) <= 5 for k in ('flick', 'track', 'storm')) and 'median' in rep['flick']['line'] and 'dodged' in rep['storm']['line'] and len(rep.get('tip', '')) > 10, rep)
    ok('the race against the host has a verdict', s['race'] and s['race']['mode'] == 'house' and s['race']['label'] == 'NIM', s['race'])
    ok('a booth flight adds its whole score to the climb, and a first flight has no earlier one to compare',
       s['climb'] and s['climb']['gain'] == last['score'] and s['climb']['total'] == last['score'] and s['since'] is None, (s['climb'], s['since']))
    link = urllib.parse.urlsplit(s['link'])
    query = urllib.parse.parse_qs(link.query)
    ok('the take-home link preserves this sky and rules version within the encoder capacity',
       link.scheme == 'https' and query.get('sky') == [last['sky']] and query.get('rules') == [last['rules']]
       and bool(query.get('ghost')) and len(s['link'].encode()) <= 213, s['link'])

    # ----- booth reset -----
    g.run(20500)
    s = g.st()
    ok('an idle results screen returns to the title after 20 seconds', s['state'] == 'attract', s['state'])
    ok('nothing of the last fan is left for the next one', s['initials'].strip() == '' and s['last'] is None, (s['initials'], s['last']))


def run_b(g):
    saved = g.st()['saved']
    g.start()
    first = [o for o in g.st()['g']['targets'] if o['kind'] == 'puff']
    ok('every run today opens on the same first cloud', first and first_cloud.get('a') == (round(first[0]['x']), round(first[0]['y'])), (first_cloud.get('a'), first[:1]))
    s = g.until(lambda s: s['state'] != 'play', limit_s=20, step=250)
    ok('a run nobody touches goes back to the title within 9 seconds', s['state'] == 'attract')
    ok('an untouched run saves nothing', s['saved'] == saved, (saved, s['saved']))


def run_c(g):
    saved = g.st()['saved']
    g.start()
    g.click(40, H - 30)  # one click into empty sky
    s = g.until(lambda s: s['state'] != 'play', limit_s=20, step=250)
    ok('a run with no cloud popped ends early and saves nothing', s['state'] == 'attract' and s['saved'] == saved, (s['state'], saved, s['saved']))


def run_d(g):
    saved = g.st()['saved']
    g.start()
    s = g.st()
    ok('a later pilot races every run saved today as a ghost', s['g']['mode'] == 'field' and s['g']['field'] == saved, (s['g']['mode'], s['g']['field'], saved))
    g.pop(4)
    s = g.until(lambda s: s['state'] != 'play', limit_s=20, step=250)
    ok('in booth mode a run left alone for 10 seconds ends', s['state'] == 'entry', s['state'])
    g.run(30500)
    s = g.st()
    ok('an abandoned initials screen saves as ??? and resets', s['state'] == 'attract' and s['saved'] == saved + 1, (s['state'], saved, s['saved']))


def handoff_and_clock_checks(g):
    g.start()
    g.pop(4)
    g.until(lambda s: s['state'] == 'entry', limit_s=20, step=250)
    g.run(700)
    for letter in 'SKY':
        g.page.keyboard.press(letter)
    g.press('SAVE SCORE')
    g.run(700)
    g.press('NEXT PILOT')
    ok('NEXT PILOT clears initials without waiting for the idle reset', g.st()['state'] == 'play' and not g.st()['initials'].strip())
    ok('NEXT PILOT clears the prior result before the new countdown', g.st()['last'] is None)
    g.run(2500)
    g.pop(2)
    g.until(lambda s: s['state'] == 'entry', limit_s=20, step=250)
    g.run(700)
    g.page.keyboard.press('A')
    g.press('SAVE SCORE')
    g.run(700)
    g.page.keyboard.press('Enter')
    ok('keyboard handoff also clears initials for the next fan', g.st()['state'] == 'play' and not g.st()['initials'].strip())
    saved = g.st()['saved']
    g.page.clock.fast_forward(15000)
    ok('a suspended frame does not extend an untouched turn', g.st()['state'] == 'attract' and g.st()['saved'] == saved)

    g.start()
    g.pop(2)
    g.page.evaluate("""() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }""")
    ok('hiding a running game cancels the unfinished turn without a score', g.st()['state'] == 'attract' and g.st()['saved'] == saved)

    g.start()
    g.pop(2)
    g.until(lambda s: s['state'] == 'entry', limit_s=20, step=250)
    g.page.clock.fast_forward(31000)
    ok('an initials timeout uses elapsed time across a frame stall', g.st()['state'] == 'attract' and g.st()['saved'] == saved + 1)
    want = ['saved', 'untouched', 'no-hits', 'unnamed', 'saved', 'saved', 'untouched', 'hidden', 'unnamed']
    ok('the turn log holds every turn of this session with its outcome', g.st()['turns'] == want, g.st()['turns'])
    log = g.page.evaluate("() => { const t = window.__ghostrise.Turns; return { sum: t.summary(), csv: t.csv().split('\\r\\n').length, text: localStorage.getItem(t.key()) }; }")
    ok('the turn log counts played turns, times them and stores no initials',
       log['sum']['started'] == 9 and log['sum']['played'] == 5 and log['sum']['medianReady'] > 10000 and log['csv'] == 10 and 'SKY' not in log['text'], log['sum'])

    # the same initials come back: the results compare this flight with their last one
    g.start()
    g.pop(2)
    g.until(lambda s: s['state'] == 'entry', limit_s=20, step=250)
    g.run(700)
    for letter in 'SKY':
        g.page.keyboard.press(letter)
    g.press('SAVE SCORE')
    s = g.st()
    ok('a returning pilot is compared with the last flight under the same initials',
       s['state'] == 'results' and s['since'] and s['since']['name'] == 'SKY' and s['since']['flight'] == 2, s['since'])
    g.run(20500)
    ok('the comparison and the lift leave with the fan', g.st()['state'] == 'attract' and g.st()['since'] is None and g.st()['climb'] is None)


def board_checks(b):
    ctx = b.new_context(viewport={'width': 1920, 'height': 1080})
    pg = ctx.new_page()
    pg.goto(BASE + '/index.html')
    pg.wait_for_timeout(500)
    pg.evaluate("""() => { const k = window.__ghostrise, S = k.Store, course = k.Relay.context();
      for (let i = 0; i < 12; i++) S.add({ ...course, name: 'T' + String(i).padStart(2, '0'), score: 60000 - i * 3100, acc: 90, rt: 400, bestRt: 250, combo: 20, storms: 0, hits: 90, shots: 100 });
      S.add({ ...course, sky: 'OTHER-SKY', name: 'ALT', score: 99000, acc: 90, rt: 400, bestRt: 250, combo: 20, storms: 0 });
      S.add({ name: 'OLD', score: 98000, acc: 90, rt: 400, bestRt: 250, combo: 20, storms: 0 }); }""")
    for (w, h) in ((1280, 720), (1366, 768), (1920, 1080), (3840, 2160), (1080, 1920)):
        bd = ctx.new_page()
        bd.set_viewport_size({'width': w, 'height': h})
        bd.goto(BASE + '/board.html')
        bd.wait_for_timeout(400)
        m = bd.evaluate("""() => { const lis = [...document.querySelectorAll('#list li')]; const side = document.querySelector('aside').getBoundingClientRect();
          const cut = [...document.querySelectorAll('aside > .card')].filter(c => getComputedStyle(c).display !== 'none').filter(c => { const r = c.getBoundingClientRect(); return r.bottom > side.bottom + 1 || r.right > side.right + 1 || c.scrollWidth > c.clientWidth + 1; }).map(c => c.id);
          return { rows: lis.length, visible: lis.filter(li => { const r = li.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.height > 20; }).length, footer: document.querySelector('footer').getBoundingClientRect().bottom <= innerHeight, staffHint: /Shift/.test(document.querySelector('footer').textContent), cut }; }""")
        ok(f'leaderboard screen shows all ten rows at {w}x{h}', m['rows'] == 10 and m['visible'] == 10 and m['footer'], m)
        ok(f'no card beside the list is cut off at {w}x{h}', not m['cut'], m['cut'])
        if w == 1920:
            ok('the public leaderboard screen shows no staff keys', not m['staffHint'])
        bd.close()

    # the flight in progress shows up as a live row and leaves no ghost behind
    bd = ctx.new_page()
    bd.goto(BASE + '/board.html')
    bd.wait_for_timeout(300)
    scoped = bd.evaluate("""() => ({ names: [...document.querySelectorAll('#list li .n')].map(n => n.textContent), count: document.querySelector('#runs').textContent })""")
    ok('the board excludes other skies and legacy scores from both ranks and statistics',
       'ALT' not in scoped['names'] and 'OLD' not in scoped['names'] and scoped['count'] == '12', scoped)
    climb = bd.evaluate("""() => ({ alt: document.querySelector('#alt').textContent, next: document.querySelector('#altnext').textContent,
      bar: parseFloat(document.querySelector('#altbar').style.width), live: parseFloat(document.querySelector('#altlive').style.width) })""")
    ok('the climb adds up the twelve flights on this sky and names the next layer',
       climb['alt'] == '515,400' and climb['next'] == 'LOW ORBIT 800,000' and 28 < climb['bar'] < 30 and climb['live'] == 0, climb)
    pg.bring_to_front()
    pg.mouse.click(960, 460)
    pg.wait_for_timeout(3600)  # countdown plus a second of play, in real time
    t = pg.evaluate("() => window.__ghostrise.g.targets.filter(o => o.kind === 'puff')[0]")
    if t:
        pg.mouse.click(t['x'], t['y'])
    pg.wait_for_timeout(500)
    live = bd.evaluate("""() => { const li = document.querySelector('#list li.live'); return li ? { text: li.textContent, rows: document.querySelectorAll('#list li').length, card: document.querySelector('#ltitle').textContent, bar: !document.querySelector('#lbarwrap').hidden } : null; }""")
    ok('the run in progress shows as a live row on the leaderboard screen', live and 'NOW FLYING' in live['text'] and live['rows'] == 10 and live['card'] == 'NOW FLYING' and live['bar'], live)
    lift = bd.evaluate("""() => ({ live: parseFloat(document.querySelector('#altlive').style.width), note: document.querySelector('#altnote').textContent,
      on: document.querySelector('#climb').classList.contains('lifting'), alt: document.querySelector('#alt').textContent })""")
    ok('a flight in the air shows on the climb before it is saved', lift['live'] > 0 and 'in flight' in lift['note'] and lift['on'] and lift['alt'] == '515,400', lift)
    pg.wait_for_timeout(2200)  # past second three of the run, when places are called
    chase = bd.evaluate("""() => ({ lanes: !document.querySelector('#chase').hidden, rival: document.querySelector('#cname').textContent, head: document.querySelector('#lname').textContent,
      row: (document.querySelector('#list li.live') || {}).textContent || '', you: parseFloat(document.querySelector('#ybar').style.width), other: parseFloat(document.querySelector('#cbar').style.width) })""")
    ok('the leaderboard screen shows the chase: a place on pace and two lanes', chase['lanes'] and chase['rival'].startswith('T') and chase['head'].startswith('ON PACE FOR #') and 'on pace' in chase['row'] and max(chase['you'], chase['other']) == 100, chase)
    full = bd.evaluate("""() => { const side = document.querySelector('aside').getBoundingClientRect();
      return [...document.querySelectorAll('aside > .card')].filter(c => getComputedStyle(c).display !== 'none').filter(c => { const r = c.getBoundingClientRect(); return r.bottom > side.bottom + 1 || r.right > side.right + 1 || c.scrollWidth > c.clientWidth + 1; }).map(c => c.id); }""")
    ok('no card is cut while a flight, its chase, the climb and the code share the column', not full, full)
    code = bd.evaluate("() => ({ shown: !document.querySelector('#home').hidden, size: document.querySelector('#qr').width, text: document.querySelector('#hometext').textContent })")
    ok('the leaderboard screen offers the line a warm-up code', code['shown'] and code['size'] >= 29 * 8 and 'phone' in code['text'], code)
    ok('the warm-up screen identifies its score target as a model pace', 'model pace' in code['text'], code['text'])
    pg.close()  # the fan's window disappears mid-run
    bd.wait_for_timeout(3600)
    gone = bd.evaluate("() => ({ live: !!document.querySelector('#list li.live'), card: document.querySelector('#ltitle').textContent, lift: parseFloat(document.querySelector('#altlive').style.width), alt: document.querySelector('#alt').textContent })")
    ok('a closed game window leaves no ghost row behind', not gone['live'] and gone['card'] == 'LATEST FLIGHT', gone)
    ok('an unsaved flight leaves the climb where it was', gone['lift'] == 0 and gone['alt'] == '515,400', gone)

    st = ctx.new_page()
    st.goto(BASE + '/board.html?staff')
    st.wait_for_timeout(300)
    ok('the staff screen has a remove button on every row', st.evaluate("() => document.querySelectorAll('#list li .x').length") == 10)
    panel = st.evaluate("() => ({ log: !document.querySelector('#turns').hidden, code: document.querySelector('#home').hidden, turns: document.querySelector('#tcount').textContent })")
    ok('the staff screen shows the turn log instead of the warm-up code', panel['log'] and panel['code'] and panel['turns'].isdigit(), panel)
    tools = st.evaluate("""() => ({ report: !!document.querySelector('#export-report'), rate: document.querySelector('#trate').textContent,
      free: document.querySelector('#tfree').textContent, scope: document.querySelector('#tcount').nextElementSibling.textContent,
      median: document.querySelector('#tmedian').nextElementSibling.textContent, rateLabel: document.querySelector('#trate').nextElementSibling.textContent })""")
    ok('the staff screen labels the logged-turn scope, played-turn median and pace estimate',
       tools['report'] and (tools['rate'] == '-' or tools['rate'].isdigit()) and tools['free'].isdigit()
       and tools['scope'] == 'TURNS LOGGED, ALL SKIES' and tools['median'] == 'MEDIAN PLAYED TURN'
       and tools['rateLabel'] == 'PACE ESTIMATE / HOUR', tools)
    st.on('dialog', lambda d: d.accept())
    st.click('#list li:first-child .x')
    st.wait_for_timeout(300)
    names = st.evaluate("() => [...document.querySelectorAll('#list li .n')].map(n => n.textContent)")
    ok('staff can take one score off the board', 'T00' not in names and names[0] == 'T01', names[:3])
    bd.wait_for_timeout(300)
    ok('the other screen drops it too', 'T00' not in bd.evaluate("() => [...document.querySelectorAll('#list li .n')].map(n => n.textContent)"))
    ctx.close()


def offline_checks(b):
    ctx = b.new_context(viewport={'width': W, 'height': H})
    pg = ctx.new_page()
    pg.goto(BASE + '/index.html?booth')
    ready = pg.evaluate("""async () => { if (!('serviceWorker' in navigator) || !isSecureContext) return 'unsupported';
      const reg = await navigator.serviceWorker.ready; for (let i = 0; i < 50 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 100));
      return { scope: reg.scope, script: reg.active && reg.active.scriptURL, build: window.__ghostrise.BUILD, controlled: !!navigator.serviceWorker.controller }; }""")
    if ready == 'unsupported':
        print('SKIP offline checks: this address is not a secure context (use localhost or 127.0.0.1)')
        ctx.close()
        return
    ok('the offline cache is registered under the build label', ready['controlled'] and ready['script'].endswith('sw.js?v=' + ready['build']), ready)
    ctx.set_offline(True)
    pg.reload()
    pg.wait_for_timeout(600)
    ok('with the network gone, a reloaded station still starts', pg.evaluate("() => !!window.__ghostrise && window.__ghostrise.state") == 'attract')
    bd = ctx.new_page()
    bd.goto(BASE + '/board.html')
    bd.wait_for_timeout(400)
    ok('with the network gone, the leaderboard screen still loads', bd.evaluate("() => !!document.querySelector('#list li')"))
    ctx.close()


def phone_checks(b):
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    pg.goto(BASE + '/index.html?capture')
    pg.wait_for_timeout(300)
    pg.evaluate("() => { window.__go(); for (let i = 0; i < 60 * 9; i++) window.__step(1 / 60); }")
    m = pg.evaluate("""() => { const k = window.__ghostrise; const c = document.createElement('canvas').getContext('2d'); c.font = '900 30px "Arial Black", "Segoe UI Black", "Helvetica Neue", system-ui, sans-serif';
      return { buttons: k.buttons.map(b => b.label), scoreRight: 12 + c.measureText('148,891').width, multLeft: innerWidth - 12 - c.measureText('x3.5').width }; }""")
    ok('phone: nothing sits on top of the timer during a run', not m['buttons'], m['buttons'])
    ok('phone: score and multiplier do not collide', m['scoreRight'] + 8 < m['multLeft'], m)
    ctx.close()


def relay_checks(b):
    ctx = b.new_context(viewport={'width': 1280, 'height': 720})
    tv = ctx.new_page()
    tv.goto(RELAY + '/board.html')
    tv.wait_for_timeout(1500)
    ok('relay: the leaderboard screen knows it is relay-fed', tv.evaluate("() => /relay/.test(document.querySelector('footer').textContent)"))
    course = tv.evaluate("""async () => { const { today } = await import('./js/store.js');
      const { RULESET } = await import('./js/rules.js'); return { day: today(), sky: today(), rules: RULESET }; }""")
    day = course['day']
    rid = 'chk' + format(int(time.time() * 1000), 'x')[-8:]
    body = json.dumps({**course, 'id': rid, 'name': 'TST', 'score': 4321, 'acc': 90, 'rt': 400, 'bestRt': 250, 'combo': 12, 'storms': 0, 'ts': int(time.time() * 1000)}).encode()
    req = urllib.request.Request(RELAY + '/api/scores', data=body, method='POST')
    key = os.environ.get('GHOSTRISE_STATION_KEY')
    if key:
        req.add_header('X-Station-Key', key)
    urllib.request.urlopen(req).read()
    tv.wait_for_timeout(800)
    m = tv.evaluate("() => ({ row: !!document.querySelector('#list li.new'), pop: document.querySelector('#latest').classList.contains('pop') })")
    ok('relay: a new score from another station is highlighted on the big screen', m['row'] and m['pop'], m)
    station = ctx.new_page()
    station.goto(RELAY + '/index.html?booth&key=test-key-123')
    station.wait_for_timeout(1500)
    s = station.evaluate("() => ({ expected: window.__ghostrise.Relay.expected, on: window.__ghostrise.Relay.on, url: location.search, stored: localStorage.getItem('skyflick.v1.stationKey') })")
    ok('relay: a station finds the relay it was served by', s['expected'] and s['on'], s)
    ok('relay: the station key is kept on the machine and taken out of the address', s['stored'] == 'test-key-123' and 'key' not in s['url'] and 'booth' in s['url'], s)

    # the relay laptop drops off the network: the station keeps the score and sends it later
    station.route('**/api/**', lambda route: route.abort())
    queued = station.evaluate("""async () => { const k = window.__ghostrise; await k.Relay.check();
      const e = k.Store.add({ ...k.Relay.context(), name: 'QUE', score: 2222, acc: 90, rt: 400, bestRt: 300, combo: 9, storms: 0, hits: 30, shots: 33 });
      await new Promise(r => setTimeout(r, 300)); return { id: e.id, on: k.Relay.on, queued: k.Relay.queued }; }""")
    ok('relay: with the relay unreachable a score waits on the station', not queued['on'] and queued['queued'] == 1, queued)
    station.unroute('**/api/**')
    sent = station.evaluate("async () => { const k = window.__ghostrise; await k.Relay.tick(); return { on: k.Relay.on, queued: k.Relay.queued }; }")
    listed = urllib.request.urlopen(RELAY + '/api/scores?limit=500&day=' + day).read().decode()
    ok('relay: the waiting score is sent when the relay is back', sent['on'] and sent['queued'] == 0 and queued['id'] in listed, sent)

    staff = os.environ.get('GHOSTRISE_STAFF_KEY')
    if staff:
        tv.wait_for_timeout(600)
        has = lambda name: name in tv.evaluate("() => [...document.querySelectorAll('#list li .n')].map(n => n.textContent)")
        seen = has('QUE')
        req = urllib.request.Request(RELAY + '/api/scores?id=' + queued['id'], method='DELETE')
        req.add_header('X-Staff-Key', staff)
        urllib.request.urlopen(req).read()
        tv.wait_for_timeout(600)
        ok('relay: a score staff remove disappears from the big screen at once', seen and not has('QUE'))
        req = urllib.request.Request(RELAY + '/api/scores?day=' + day, method='DELETE')
        req.add_header('X-Staff-Key', staff)
        urllib.request.urlopen(req).read()
        tv.wait_for_timeout(600)
        ok('relay: clearing the day empties the big screen', tv.evaluate("() => !!document.querySelector('#list li.empty')"))
    else:
        print('SKIP relay staff checks: set GHOSTRISE_STAFF_KEY to the key the relay was started with')
    ctx.close()


with sync_playwright() as p:
    browser = launch(p)
    ctx = browser.new_context(viewport={'width': W, 'height': H})
    game = Game(ctx, '?booth')
    run_a(game)
    run_b(game)
    run_c(game)
    run_d(game)
    handoff_and_clock_checks(game)
    ok('no script errors during the booth runs', not game.errors, game.errors)
    ctx.close()
    board_checks(browser)
    offline_checks(browser)
    phone_checks(browser)
    if RELAY:
        relay_checks(browser)
    browser.close()

print(f'{sum(results)} passed, {len(results) - sum(results)} failed')
sys.exit(0 if all(results) else 1)

