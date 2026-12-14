<p align="center"><img src="media/hero.png" alt="SKYFLICK title screen: a pilot named Nim, a happy cloud, a storm cloud and a gold comet over a neon sunset" width="100%"></p>

# SKYFLICK

**A 45-second flick drill made for the esports booth line.** Pop the happy clouds fast, grab the gold comets, and never touch a storm. One tap to start, a clear score at the end, and a live leaderboard that keeps running with no internet.

**Play it now:** https://alenza.dev/skyflick/ (desktop or phone)
**Booth mode:** https://alenza.dev/skyflick/?booth
**Leaderboard screen:** https://alenza.dev/skyflick/board.html

Built for Category 3 (Event Mini Game) of the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026.

<p align="center"><img src="media/skyflick.gif" alt="Gameplay: clouds popping, combo multiplier, storm phase and the results screen" width="80%"></p>

## How to play

| Phase | Time | What happens |
| --- | --- | --- |
| FLICK | 0 to 15 s | One happy cloud at a time. Snap to it. Faster pops score more. |
| TRACK | 15 to 30 s | Two clouds that move. Stay on them. |
| STORM | 30 to 45 s | Grumpy storm clouds appear. Hitting one costs 300 points and your combo. |

- Every 5 hits in a row raises the multiplier by 0.5, up to x4. A miss or a timed-out cloud resets it.
- Gold comets streak across the sky four times per run for 500 points times your multiplier.
- At the end: three initials, then accuracy, average reaction time, fastest pop, best combo, storms hit and your rank for the day.

Controls: mouse click or tap. That is all. Keyboard works for initials (type letters, Enter to save). M mutes.

## Why it fits a booth

| Booth need | How SKYFLICK handles it |
| --- | --- |
| Anyone can start | One tap or click from the title screen. The rules fit in one line on screen. |
| Keep the line moving | A run is always 45 seconds plus a 2.4 second countdown. |
| Reset between fans | In booth mode an idle results screen returns to the title after 20 seconds. An abandoned initials screen saves as ??? and resets too. |
| Competition | Daily top 10 on the title screen, on the results screen and on a separate leaderboard screen. |
| Venue Wi-Fi drops | Scores live in the browser on the booth machine. A service worker caches the game after the first load. |
| A useful gamer skill | Flick speed, tracking and target discipline (the storm phase punishes panic clicking). |
| Stays responsive | A soak mode lets a bot play run after run and reports frames per second, peak object counts and errors. See [Testing](#testing). |

## Booth setup

**One machine, two screens (no network at all):** open `index.html?booth` full screen on the play monitor and `board.html` on the second monitor, in the same browser. The board updates the moment a score is saved (BroadcastChannel and storage events).

**Several play stations, one big board:** run the Java booth relay on one laptop and point every device at it over the local network.

```
cd server
javac -d out $(find src -name '*.java')
java -cp out dev.skyflick.relay.Relay --port 8090 --web .. --data skyflick-scores.jsonl
```

Then open `http://<laptop-ip>:8090/?booth` on each station and `http://<laptop-ip>:8090/board.html` on the TV. Stations send each score to the relay (and retry if the network blips), pull everyone else's scores every 10 seconds, and board screens get new scores pushed live over Server-Sent Events.

Staff tools on the board screen: E exports today's scores as CSV, Shift+R clears today (local). To clear the relay's day, start it with `SKYFLICK_STAFF_KEY` set and send `DELETE /api/scores?day=YYYY-MM-DD` with header `X-Staff-Key`.

## Architecture

```mermaid
flowchart LR
  subgraph Station["Play station (any browser)"]
    G[game.js<br/>canvas game loop] --> S[store.js<br/>localStorage leaderboard]
    S -- BroadcastChannel --> B[board.html<br/>second screen]
  end
  S -- "POST /api/scores (optional)" --> R[Java booth relay<br/>JDK only]
  R -- "GET /api/scores" --> S
  R -- "SSE /api/events" --> T[board.html on the booth TV]
  R --> F[(append-only<br/>scores.jsonl)]
```

- **Game:** plain JavaScript modules and one canvas. No framework, no build step, no image files. Every character (Nim the pilot, Puff clouds, Storm clouds, Comets) and the neon sky are drawn in code in `js/art.js`.
- **Sound:** every effect and the music loop are synthesized live with the Web Audio API (`js/audio.js`). No audio files.
- **Leaderboard:** `js/store.js`, capped at 2,000 entries so storage never fills, with CSV export.
- **Booth relay:** `server/src/dev/skyflick/relay`, Java 21 with the JDK's built-in HTTP server and virtual threads. Validates every score (3-character names, score range, id format), ignores duplicate ids so clients can retry safely, appends each score as one JSON line so a power cut loses at most one flight, skips damaged lines on restart, caps request bodies at 4 KB and blocks path traversal.

## JetBrains tools

| Tool | What it did |
| --- | --- |
| IntelliJ IDEA Community Edition 2025.2.5 | The repo is an IntelliJ IDEA project: `.idea/` holds the module setup (Java 21 source and test roots in `skyflick.iml`), the code style, the `Booth` inspection profile and two run configurations, **Booth Relay** and **Relay Tests**. The relay is compiled and run with the JetBrains Runtime 21 that ships with IntelliJ IDEA. |
| Qodana Community for JVM | Static analysis built on IntelliJ IDEA inspections, run with `qodana.yaml` in this repo. Run 1 flagged 3 problems in the relay (an ignored queue result, a loop that could never end cleanly, a missing @Serial). All 3 were fixed and run 2 came back with 0 problems. Details: [docs/qodana](docs/qodana/README.md). |

Open the folder in IntelliJ IDEA and use the run configurations to start the relay or run its tests.

## Testing

**Relay tests** (plain Java, no framework): `java -cp out dev.skyflick.relay.RelayTest` after compiling `src` and `test`. 20 checks: JSON parsing, input validation, ranking and tie breaks, duplicate ids, persistence across restarts with a damaged line, the HTTP API, live events reaching a board, oversized and bad requests, the staff key, and a burst of 500 score posts from 8 threads (all 500 stored).

**Soak test:** open `index.html?soak` and a bot plays full runs back to back, with an overlay showing runs, average and minimum frames per second, peak targets and particles, and errors. Soak scores go to a separate leaderboard so they never mix with real players.

Soak run on Dec 14 2026 (headless Chrome, 1280x720, on a shared build machine that was busy with other jobs): 12 full 45-second runs back to back in one page with no reload, 0 errors, average 55 frames per second (lowest one-second sample 26), at most 5 targets and 188 particles on screen, JavaScript heap 1.3 MB at start and 3.7 MB at the end.

## Run locally

```
python3 -m http.server 8000
```

Open http://localhost:8000/. ES modules need a local server, so double-clicking index.html will not work.

## Project layout

```
index.html, board.html       game and leaderboard screen
js/game.js                   game loop, phases, scoring, screens, booth and soak modes
js/art.js                    all characters and scenery, drawn in code
js/audio.js                  synthesized sound effects and music
js/store.js                  offline leaderboard and optional relay sync
js/board.js                  second-screen leaderboard
sw.js                        offline cache
server/                      Java booth relay and its tests
.idea/, skyflick.iml         IntelliJ IDEA project
qodana.yaml, docs/qodana     static analysis setup and results
```

## Credits

Made by John K. Original characters, art, sound and music. No third-party assets.

MIT License, see [LICENSE](LICENSE).
