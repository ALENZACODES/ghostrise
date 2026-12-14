"""Soak test driver: a bot plays run after run in one page with no reload, and the numbers are saved.

Needs Python 3, `pip install playwright` and Chrome (set CHROME to its path if it is not found).
Serve the repo first, for example:   python3 -m http.server 8000 --bind 127.0.0.1

    python3 tools/soak.py http://127.0.0.1:8000 --minutes 480 --out docs/soak/my-run.json

By default the bot plays in booth mode on a leaderboard already holding 2,000 scores, and does what
real fans do: taps and walks away, leaves the initials screen untouched, double-clicks SAVE SCORE,
lets the results screen time out. Each of those has one correct outcome; anything else is a fault.
The output also carries the station's own turn log for the run (turnLog): turns by outcome and the
median time from a start action to a free station. Those are the bot's times, not a person's.
Add --headed to watch it on a real display, which is also how to get frame rates for real hardware
(headless Chrome draws in software).
"""
import argparse
import datetime
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('base', help='address the game is served from')
ap.add_argument('--minutes', type=float, default=30)
ap.add_argument('--fill', type=int, default=2000, help='scores on the soak leaderboard before the first run')
ap.add_argument('--no-booth', action='store_true', help='plain back-to-back runs without the booth behaviours')
ap.add_argument('--run', type=int, default=0, help='seconds per run for a quick trial of the driver (soak mode only; a real run is 45)')
ap.add_argument('--size', default='1280x720')
ap.add_argument('--headed', action='store_true')
ap.add_argument('--note', default='', help='where this ran, in your own words (machine, display)')
ap.add_argument('--out', default='')
args = ap.parse_args()
w, h = (int(v) for v in args.size.lower().split('x'))

SUMMARY = """() => { const s = window.__soak, k = window.__ghostrise; const secs = Math.max(1, (Date.now() - s.started) / 1000);
  const pct = p => { let seen = 0; const want = s.frames * p; for (let i = 0; i < s.frameMs.length; i++) { seen += s.frameMs[i]; if (seen >= want) return i; } return 100; };
  const mb = v => +(v / 1048576).toFixed(2);
  return { minutes: +(secs / 60).toFixed(1), flights: s.flights, saved: s.saved, walkaways: s.walkaways, abandoned: s.abandons, doubleClicks: s.doubleClicks, idleResets: s.idleResets,
    faults: s.faults, faultLog: s.faultLog, errors: s.errors, frames: s.frames, fps: +(s.frames / secs).toFixed(1),
    frameMs: { p50: pct(0.5), p95: pct(0.95), p99: pct(0.99) }, longFrames: s.longFrames, longFramePct: +(100 * s.longFrames / Math.max(1, s.frames)).toFixed(2),
    maxTargets: s.maxEntities, maxParticles: s.maxParts, heapStartMB: mb(s.heapStart), heapNowMB: mb(s.heapNow), heapAfterGcMB: s.heapAfterGc,
    scores: s.scores, boardSize: k.Store.all().length, turnLog: k.Turns ? k.Turns.summary() : null, build: k.BUILD, state: k.state }; }"""

query = '?soak' + ('' if args.no_booth else '&booth') + (f'&fill={args.fill}' if args.fill else '') + (f'&run={args.run}' if args.run else '')
chrome = os.environ.get('CHROME')
flags = ['--no-sandbox', '--enable-precise-memory-info', '--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required']
with sync_playwright() as p:
    opts = dict(headless=not args.headed, args=flags)
    if chrome:
        browser = p.chromium.launch(executable_path=chrome, **opts)
    else:
        found = next((c for c in ('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser') if os.path.exists(c)), None)
        browser = p.chromium.launch(executable_path=found, **opts) if found else p.chromium.launch(channel='chrome', **opts)
    page = browser.new_page(viewport={'width': w, 'height': h})
    page_errors = []
    page.on('pageerror', lambda e: page_errors.append(str(e)))
    page.goto(args.base.rstrip('/') + '/index.html' + query)
    page.wait_for_timeout(1000)
    end = time.time() + args.minutes * 60
    last = None
    while time.time() < end:
        page.wait_for_timeout(int(min(30, max(1, end - time.time())) * 1000))
        last = page.evaluate(SUMMARY)
        heap = last['heapAfterGcMB'][-1] if last['heapAfterGcMB'] else last['heapNowMB']
        print(f"{last['minutes']:6.1f} min  flights {last['flights']:4d}  saved {last['saved']:4d}  faults {last['faults']}  errors {last['errors'] + len(page_errors)}  "
              f"fps {last['fps']:5.1f}  p95 {last['frameMs']['p95']} ms  heap {heap} MB", flush=True)
    version = browser.version
    browser.close()

heaps = last.pop('heapAfterGcMB')
scores = sorted(last.pop('scores'))
result = {
    'date': datetime.date.today().isoformat(),
    'build': last.pop('build'),
    'page': 'index.html' + query,
    'browser': ('headed ' if args.headed else 'headless ') + 'Chrome ' + version,
    'viewport': f'{w}x{h}',
    'note': args.note,
    **last,
    'errors': last['errors'] + len(page_errors),
    'pageErrors': page_errors[:10],
    'heapAfterGcMB': {'samples': len(heaps), 'first': heaps[0] if heaps else None, 'last': heaps[-1] if heaps else None, 'min': min(heaps) if heaps else None, 'max': max(heaps) if heaps else None},
    'score': {'lowest': scores[0], 'median': scores[len(scores) // 2], 'highest': scores[-1]} if scores else None,
}
result.pop('state', None)
text = json.dumps(result, indent=1)
print(text)
if args.out:
    os.makedirs(os.path.dirname(args.out) or '.', exist_ok=True)
    with open(args.out, 'w') as f:
        f.write(text + '\n')
sys.exit(0 if result['faults'] == 0 and result['errors'] == 0 else 1)
