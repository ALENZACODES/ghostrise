<p align="center"><img src="media/hero.png" alt="SKYFLICK title screen: a pilot named Nim, a happy cloud, a storm cloud and a gold comet over a neon sunset" width="100%"></p>

# SKYFLICK

**A 45-second flick drill made for the esports booth line.** Pop the happy clouds fast, grab the gold comets, and never touch a storm. One tap to start, a clear score at the end, and a second screen that shows today's top 10 and follows the run in progress, all with no internet.

**Play it now:** https://alenza.dev/skyflick/ (desktop or phone)
**Booth mode:** https://alenza.dev/skyflick/?booth
**Leaderboard screen:** https://alenza.dev/skyflick/board.html
**Setting it up at an event:** [BOOTH.md](BOOTH.md)

Built for Category 3 (Event Mini Game) of the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026.

<p align="center"><img src="media/skyflick.gif" alt="Moments from one run: clouds popping, the TRACK and STORM phases, the initials keys and the results screen" width="80%"></p>

The picture and the animation above are rendered from the game by `tools/make_media.py`. A scripted player is at the controls and its score is saved as BOT.

## How to play

| Phase | Time | What happens |
| --- | --- | --- |
| FLICK | 0 to 15 s | One happy cloud at a time. Snap to it. Faster pops score more. |
| TRACK | 15 to 30 s | Two clouds that move. Stay on them. |
| STORM | 30 to 45 s | Grumpy storm clouds appear. Hitting one costs 300 points and your combo. |

- Every 5 hits in a row raises the multiplier by 0.5, up to x4. A missed click or a cloud that times out resets it.
- Gold comets streak across the sky four times per run for 500 points times your multiplier. One that gets away costs nothing.
- A storm only counts when the click lands on its body, and never while it is still fading in. A cloud next to a storm is always the cloud.
- At the end: three initials, then accuracy, flick time, fastest flick, best combo, clouds popped, storms hit and your rank for the day.

**Flick time** is the median time from a cloud appearing to you popping it, in the FLICK phase only, where one cloud is on screen and that time is a real reaction plus a real flick. It is measured from the frame the cloud is first drawn to the click's own timestamp, so slow motion and frame pacing cannot shorten it. Anything under 120 ms is a lucky click, not a reaction, and is left out of both numbers.

Controls: mouse click or tap. That is all. Initials are three taps on the on-screen letters, or typed (Enter saves). M mutes outside booth mode.

## Why it fits a booth

| Booth need | How SKYFLICK handles it |
| --- | --- |
| Anyone can start | One tap or click from the title screen. The rules fit in one line on screen. |
| Keep the line moving | A run is 45 seconds plus a 2.4 second countdown. Initials take three taps. |
| Reset between fans | Booth mode returns an idle results screen to the title after 20 seconds, and the next fan starts with empty initials. |
| Fans who walk away | A run nobody touches returns to the title after 8 seconds and saves nothing. A run left alone for 10 seconds ends. An untouched initials screen saves the score as ??? after 30 seconds. |
| Fans in a hurry | The last frantic click of a run, or a double-click on SAVE SCORE, cannot skip a screen: the initials and results screens ignore input for their first 0.6 seconds. |
| Competition | Daily top 10 on the title screen, on the results screen and on a separate leaderboard screen that also shows the run in progress. |
| A public screen | Initials go through a name filter (the usual three-letter trouble becomes ???), and staff can remove one score or clear the day. |
| Venue Wi-Fi drops | Scores live in the browser on the booth machine. A service worker keeps the game available offline after the first load of the hosted site. |
| A useful gamer skill | Flick speed, tracking and target discipline (the storm phase punishes panic clicking), with a flick time in milliseconds to take away. |
| Stays responsive | The leaderboard is held in memory, not re-read every frame, and a soak mode plays run after run on a full board. See [Testing](#testing). |

## The second screen

`board.html` shows today's top 10, the latest flight and the day's numbers. While someone is playing on the same machine it also shows that run live: a NOW FLYING row sits at the rank the score would hold right now and climbs the board as the score grows, so the line can watch a run pass the names above it. The ten rows are sized from the screen, so they fit a 720p laptop, a 4K TV and a TV turned on its side without scrolling.

`board.html?staff` adds the staff tools: **remove** on every row, Shift+R to clear today, E to save today as CSV.

## Booth setup

[BOOTH.md](BOOTH.md) is the one-page guide for event staff. In short:

**One machine, two screens (no network once loaded):** open `?booth` on the play monitor and `board.html` on the second monitor, in the same browser. The board hears about scores and the run in progress directly from the game window (BroadcastChannel and storage events).

**Several play stations, one big board:** run the Java booth relay on one laptop. The booth kit (`skyflick-booth.zip`, built by `tools/build_kit.sh` and attached to each tagged release) holds the relay, the game and a start file for Windows, macOS and Linux; it needs Java 21 and nothing else. From a checkout:

```
cd server
javac -d out $(find src -name '*.java')
java -cp out dev.skyflick.relay.Relay --port 8090 --web .. --data skyflick-scores.jsonl
```

(That `javac` line needs a Unix shell. On Windows use the booth kit or the IntelliJ IDEA run configuration.) The relay prints the exact links to open on the play stations, the big screen and the staff screen. Stations send each score to the relay, keep it queued while the network is down, and take everyone else's scores every 10 seconds; leaderboard screens get new scores, removed scores and day resets pushed live over Server-Sent Events.

Two optional keys, read from the environment: `SKYFLICK_STATION_KEY` (only stations opened with the link the relay prints can post scores) and `SKYFLICK_STAFF_KEY` (lets the staff screen remove a score or clear the day on every screen).

## Architecture

```mermaid
flowchart LR
  subgraph Station["Play station (any browser)"]
    G[game.js<br/>canvas game loop] --> S[store.js<br/>localStorage leaderboard]
    G -. "live run, 5 times a second" .-> B
    S -- BroadcastChannel --> B[board.html<br/>second screen]
  end
  S -- "POST /api/scores (optional)" --> R[Java booth relay<br/>JDK only]
  R -- "GET /api/scores" --> S
  R -- "SSE /api/events" --> T[board.html on the booth TV]
  R --> F[(append-only<br/>scores.jsonl)]
```

- **Game:** plain JavaScript modules and one canvas. No framework, no build step, no image files. Every character (Nim the pilot, Puff clouds, Storm clouds, Comets) and the neon sky are drawn in code in `js/art.js`.
- **Rules:** `js/rules.js` holds the scoring, phases, titles and the name filter as pure functions, so they are tested without a browser.
- **Sound:** every effect and the music loop are synthesized live with the Web Audio API (`js/audio.js`). No audio files.
- **Leaderboard:** `js/store.js`, capped at 2,000 entries so storage never fills, kept in memory between writes, with CSV export.
- **Offline:** `sw.js` is network-first with a cache fallback, and its cache is named after the build label in `js/build.js`, so a new deploy reaches every browser and an offline booth still starts. Over plain http on a local network browsers do not allow a service worker, so stations served by the relay need the relay laptop to load the game.
- **Booth relay:** `server/src/dev/skyflick/relay`, Java 21 with the JDK's built-in HTTP server and virtual threads. It range-checks every field of a score, filters the initials, ignores duplicate ids so clients can retry safely, and forces each score to disk before it tells the station the score is saved. A half-written last line from a power cut is skipped on restart and does not damage the next score. It serves only the game's own files, answers same-origin requests only, and caps request bodies at 4 KB.

## JetBrains tools

| Tool | What it did |
| --- | --- |
| IntelliJ IDEA | The repo is an IntelliJ IDEA project: `.idea/` holds the module setup (Java 21 source and test roots in `skyflick.iml`), the code style, the `Booth` inspection profile and three run configurations: **Booth Relay**, **Relay Tests** and **Game (local)**, which serves the game from the relay on port 8000. |
| Qodana Community for JVM | Static analysis built on IntelliJ IDEA inspections, set up in `qodana.yaml`. Run 1 flagged 3 problems in the relay and run 2 came back with 0. Run 3, with the stricter settings below, flagged an unchecked file write in the score log; after the fix, run 4 came back with 0. Two of the three pointed at real weaknesses, and both were then finished with tests: the relay reports stalled screens in `/api/health`, and `stop()` ends open event streams at once. `qodana.yaml` now also turns on the nine checks of the project's IntelliJ IDEA profile and fails on any problem, and `.github/workflows/qodana.yml` is ready to run the scan on every push once a Qodana Cloud token is added (without one it skips). Details: [docs/qodana](docs/qodana/README.md). |

Open the folder in IntelliJ IDEA and use the run configurations to start the relay, run its tests or serve the game.

## Testing

The relay tests, the game tests and the booth checks run on every push (`.github/workflows/tests.yml`).

**Relay tests** (plain Java, no framework): compile `server/src` and `server/test`, then `java -cp ... dev.skyflick.relay.RelayTest`, or use the **Relay Tests** run configuration. 45 checks: JSON parsing, input validation, the name filter, ranking and tie breaks, duplicate ids, removing one score, persistence across restarts with a damaged line and with a half-written line, which files are served, the HTTP API, live events for new scores, removals and resets, the station and staff keys, stalled screens, shutdown, and a burst of 500 score posts from 8 threads (all 500 stored).

**Game tests** (Node's built-in runner, no dependencies): `node --test` from the repo root. 38 checks: the scoring rules, phases, titles, flick statistics and name filter in `js/rules.js`; the leaderboard in `js/store.js` (ranking, the cap, merging relay scores, staff removal, CSV, and that reading the board every frame does not touch storage); and the project files (every script is in the offline cache list, every page loads files that exist, the Java and JavaScript name filters block the same words).

**Booth checks** (a real browser driven by `tools/booth_checks.py`): 47 checks of what happens between one fan and the next, including the walk-away, abandoned-initials and double-click cases from the table above, the storm and comet rules, the ten rows of the leaderboard screen at five screen sizes, the live row, the staff screen, starting with the network gone, the phone layout, and a relay booth: a relay-fed big screen, a station that loses the relay and sends its score later, and staff removals reaching every screen.

**Soak test:** `tools/soak.py` opens `index.html?soak&booth&fill=2000` and a bot plays run after run in one page with no reload, on a leaderboard that already holds 2,000 scores. In booth mode the bot also taps and walks away, leaves the initials screen untouched, double-clicks SAVE SCORE and lets results screens time out; each of those has one correct outcome and anything else is counted as a fault. Soak scores go to a separate leaderboard so they never mix with real players.

Soak run on Dec 14 2026 (headless Chrome 158, 1280x720, on a 2-core cloud machine with no GPU, so every frame was drawn in software): 30 minutes in one page with no reload, in booth mode, on a leaderboard holding 2,000 scores. 36 flights were started. 28 were saved with initials, 5 of them with a double-click on SAVE SCORE and 4 followed by a results screen left to time out. 4 were tapped and walked away from, 3 were left on the initials screen and saved as ???, and the last was still in the air when the 30 minutes ended. 0 faults and 0 errors. 59.9 frames per second on average; 99% of frames took 17 ms or less, and 28 of 107,959 (0.03%) took longer than 33 ms. JavaScript heap after a forced collection: 1.06 MB before the first flight, then level at about 2.2 MB (2.24 MB before the last flight, never above 2.31 MB).

That is 30 minutes on a machine with no graphics card, not a day at a booth. `tools/soak.py --minutes 480` gives the long run, and `--headed` on the booth PC gives frame rates for real hardware. Raw numbers: [docs/soak](docs/soak/).

## Run locally

```
python3 -m http.server 8000
```

Open http://localhost:8000/. ES modules need a local server, so double-clicking index.html will not work. The **Game (local)** run configuration does the same from IntelliJ IDEA using the relay.

## Project layout

```
index.html, board.html       game and leaderboard screen
js/game.js                   game loop, screens, input, booth and soak modes
js/rules.js                  scoring, phases, titles and the name filter as pure functions
js/art.js                    all characters and scenery, drawn in code
js/audio.js                  synthesized sound effects and music
js/store.js                  offline leaderboard, live run messages and optional relay sync
js/board.js                  second-screen leaderboard, live row and staff tools
js/build.js                  build label (change it on every deploy)
sw.js                        offline cache
server/                      Java booth relay and its tests
test/                        game tests (node --test)
tools/                       booth checks, soak driver, booth kit and media scripts
booth/                       start files that go into the booth kit
BOOTH.md                     one-page setup guide for event staff
.idea/, skyflick.iml         IntelliJ IDEA project
qodana.yaml, docs/qodana     static analysis setup and results
docs/soak                    soak test results
.github/workflows            tests, Qodana and the booth kit release
```

## Credits

Made by John K. Original characters, art, sound and music. No third-party assets.

MIT License, see [LICENSE](LICENSE).
