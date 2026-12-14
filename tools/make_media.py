"""Renders media/hero.png and media/ghostrise.gif from the game itself.

Needs Python 3, `pip install playwright pillow`, Chrome and ffmpeg.
Serve the repo first, for example:   python3 -m http.server 8000 --bind 127.0.0.1
Then:                                python3 tools/make_media.py http://127.0.0.1:8000

Both come from capture mode (index.html?capture): the game is stepped one frame at a time and a
scripted player is at the controls. Its score is saved as BOT. Nothing here stands in for a real
player or a real leaderboard.
"""
import base64
import os
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright

BASE = sys.argv[1].rstrip('/')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = os.environ.get('CHROME') or next((c for c in ('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser') if os.path.exists(c)), None)
STEP = "(n) => { for (let i = 0; i < n; i++) window.__step(1 / 60); const k = window.__ghostrise; return { state: k.state, t: k.g ? k.g.t : null }; }"

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']) if CHROME else p.chromium.launch(channel='chrome')

    # hero: the title screen, 1600x900, empty leaderboard
    page = browser.new_page(viewport={'width': 1600, 'height': 900})
    page.goto(BASE + '/index.html?capture')
    page.wait_for_timeout(300)
    page.evaluate(STEP, 90)  # 1.5 s in: the call to action is lit and the comet is clear of the title
    page.screenshot(path=os.path.join(ROOT, 'media', 'hero.png'))
    page.close()

    # animation: moments of one scripted run, 1280x720 scaled to 800x450, 10 frames a second
    page = browser.new_page(viewport={'width': 1280, 'height': 720})
    page.goto(BASE + '/index.html?capture&name=BOT')
    page.wait_for_timeout(300)
    page.evaluate('() => window.__go()')
    frames = []

    def step(seconds):
        return page.evaluate(STEP, round(seconds * 60))

    def film(seconds):
        for _ in range(round(seconds * 10)):
            step(0.1)
            data = page.evaluate("() => document.getElementById('game').toDataURL('image/jpeg', 0.93)")
            frames.append(base64.b64decode(data.split(',', 1)[1]))

    step(2.4 + 5.0); film(3.4)    # FLICK
    step(6.0); film(3.2)          # into TRACK
    step(13.0); film(3.0)         # STORM
    while step(0.25)['state'] == 'play':
        pass
    step(0.8); film(1.6)          # initials
    while step(0.1)['state'] == 'entry':
        pass
    step(0.3); film(2.0)          # results
    browser.close()

with tempfile.TemporaryDirectory() as tmp:
    for i, data in enumerate(frames):
        with open(os.path.join(tmp, f'f{i:04d}.jpg'), 'wb') as f:
            f.write(data)
    out = os.path.join(ROOT, 'media', 'ghostrise.gif')
    look = 'scale=800:450:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '10', '-i', os.path.join(tmp, 'f%04d.jpg'), '-filter_complex', look, out], check=True)
    print(len(frames), 'frames,', round(os.path.getsize(out) / 1048576, 2), 'MB')
