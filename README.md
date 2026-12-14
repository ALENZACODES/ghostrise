<p align="center"><img src="media/hero.png" alt="SKYFLICK title screen: Nim the pilot, a happy cloud, a storm cloud and a gold comet over a neon sunset" width="100%"></p>

# SKYFLICK

**A 45-second flick drill for fans in the Cloud9 booth line.** Pop happy clouds, grab gold comets and avoid storms. Each turn ends with a score, and a second screen lets the waiting line follow the run.

| Try it | Link |
| --- | --- |
| Game | https://alenza.dev/skyflick/ |
| Booth mode | https://alenza.dev/skyflick/?booth |
| Second screen | https://alenza.dev/skyflick/board.html |
| Event setup | [BOOTH.md](BOOTH.md) |

Built for Category 3 (Event Mini Game) of the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026. This is build **2026.12.14-4**. Check the build shown on the booth title screen when comparing the hosted game with this checkout.

<p align="center"><img src="media/skyflick.gif" alt="A scripted run showing the three phases, initials entry and results" width="80%"></p>

The existing picture and animation show build 2026.12.14-3. They were rendered by `tools/make_media.py` with a scripted player named BOT. They are demonstrations, not player-test evidence.

## How to play

| Phase | Time | What happens |
| --- | --- | --- |
| FLICK | 0 to 15 seconds | One happy cloud at a time. Faster pops score more. |
| TRACK | 15 to 30 seconds | Two moving clouds. Follow each one before clicking. |
| STORM | 30 to 45 seconds | Storm clouds join the targets. Hitting one costs 300 points and resets the combo. |

- Every five successful hits raises the multiplier by 0.5, up to x4. An empty click or an expired happy cloud resets the combo.
- Four gold comets cross the sky during a full run. Each scores 500 points times the current multiplier. Letting one escape costs nothing.
- Happy clouds and comets take priority if hit areas overlap. Storms have a smaller hit area and a short fade-in before they can be hit.
- Enter up to three initials, then see your score, accuracy, flick time, fastest flick, best combo, targets hit and storms hit. Targets hit includes happy clouds and comets.

Mouse clicks and touch taps use the same controls. Initials can be tapped on the screen or typed; Enter saves. M changes sound outside booth mode. Staff use `?booth&mute` for a quiet booth.

**Timing:** the active run lasts 45 seconds after a 2.4-second countdown. The run clock uses elapsed time, separately from the comet's visual slow motion. Hiding the game tab cancels the unfinished run without saving it. This prevents a paused tab from extending a competitive turn.

**Flick time:** the FLICK phase records the interval from a cloud's first drawn frame to the click or tap timestamp. The results show its median and minimum, excluding intervals below 120 ms by a display rule. That threshold is a project choice. Browser, display and input-device latency affect the measurement, so compare runs on matching hardware. No improvement in another game has been measured.

## The booth loop

| Booth need | What the game does |
| --- | --- |
| Start without an explanation | The title screen shows the targets and a short rule. Click or tap to start. |
| Hand the station to the next fan | NEXT PILOT starts a new booth run with empty initials. An idle results screen returns to the title after 20 seconds. |
| Handle a walk-away | An untouched run returns to the title after eight seconds of play. After a player has clicked, ten seconds without input ends the run. An idle initials screen saves as `???` after 30 seconds. |
| Keep a rushed click on the right screen | Initials and results ignore input for their first 0.6 seconds, so the last shot or a double-click cannot skip the result. |
| Show the line what is happening | A second window shows the top scores and the current run on the same browser profile. |
| Moderate the public board | Initials pass through a small word filter. Staff can remove a score the filter misses, clear a day and export CSV. |
| Recover after a connection problem | Relay stations queue unconfirmed scores and retry. The title screen reports connection, queue and storage problems. |

These are implemented behaviours. First-turn comprehension, staff workload and voluntary replays still need to be observed with people. [The player-trial sheet](docs/PLAYER_TRIAL.md) records those observations without turning a bot run into an audience claim.

## The second screen

Open `board.html` in another window of the **same browser profile and origin** as one play window. It shows today's top scores, the latest result and a NOW FLYING row for that local run. The live row shows where its score would rank and moves as the score changes. A live row can occupy one of the ten display rows; the screen is not always showing ten finished scores plus a live run.

The Java relay shares **finished scores** across different machines. The in-progress live row currently follows the game on the same browser profile as the board. It does not follow every remote station.

`board.html?staff` adds buttons to export CSV, clear today, remove displayed scores or remove the latest result even when it is outside the top ten. Shift+R and E provide clear and export shortcuts. Exports contain the scores currently held by that browser. The title and results screens show as many leaderboard rows as fit, while the dedicated board has room for ten. The board's stored-score count is subject to the browser's 2,000-record cap.

## Run locally

The game is plain JavaScript modules with no build step. From the repo root:

```sh
python3 -m http.server 8000
```

Open http://localhost:8000/. ES modules need a local server, so opening `index.html` as a file will not run the game.

For a Java 21 server that also collects scores:

```sh
mkdir -p out/main
javac --release 21 -d out/main $(find server/src -name '*.java')
java -cp out/main dev.skyflick.relay.Relay --port 8090 --web . --data skyflick-scores.jsonl
```

These compile commands use a Unix shell. The committed IntelliJ IDEA run configurations provide another route. Event staff can use the prepared booth kit: `bash tools/build_kit.sh` builds `dist/skyflick-booth.zip`, including launchers for Windows, macOS and Linux. The kit needs Java 21 at the venue. The tagged-release workflow is configured to attach it to a release.

The relay prints the play, big-screen and staff links. `SKYFLICK_STATION_KEY` restricts score posting to clients given the station key. `SKYFLICK_STAFF_KEY` enables removals and day resets. Use a booth-controlled network and matching play stations for a competition. The station key controls posting access; submitted scores are still calculated by the client.

## Offline setup and recovery

For one PC, open the hosted game and board online, wait for offline preparation, then disconnect and reload **both** pages before the event. Keep one play window and one board in the same normal browser profile. [BOOTH.md](BOOTH.md) has the staff checklist.

The service worker caches a complete build. A new build waits for the current pages to close before taking over, so an active booth does not mix old and new modules. Update between sessions while online, close every game and board window, reopen them, confirm the build and repeat the offline reload check.

Remote stations served over plain HTTP need the relay laptop available to load or reload the game. An already-loaded station can keep playing through a relay outage and queue its scores. A local network is required for a relay booth; internet access is not.

Scores and pending uploads use browser storage. If the browser refuses writes, the current tab keeps them in memory and shows a warning. The game results offer a CSV export for that case; export before closing or reloading the tab. A local save and a confirmed relay upload are separate statuses. Clearing browser data can remove local scores and queued uploads. Use one play window per profile; local storage does not provide a transaction across simultaneous play windows.

## Architecture

| Part | Role |
| --- | --- |
| `js/game.js`, `js/art.js` | Canvas game loop, screens, input, booth handoffs and original code-drawn characters and scenery. |
| `js/rules.js` | Pure scoring, phase, title, timing-summary and initials-filter functions. |
| `js/audio.js` | Sound effects and music synthesized through Web Audio. |
| `js/store.js`, `js/board.js` | Browser leaderboard, local live messages, staff actions and optional relay synchronization. |
| `sw.js`, `js/build.js` | Complete-build offline cache and visible build label. |
| `server/` | Java 21 relay using only the JDK: HTTP, virtual threads, Server-Sent Events and an append-only event log. |

The browser holds at most 2,000 leaderboard records, retaining today's best ten and filling the remaining space with recent scores. Counts, averages and CSV exports describe those retained records. The relay keeps the full event log and publishes a bounded score snapshot with completeness information and staff-removal records, so reconnecting screens can apply missed removals. A score or staff mutation reaches the log before it changes the relay's in-memory board. The relay requests that log writes be forced to storage before acknowledging them. This improves restart recovery; it cannot guarantee against every disk or power failure.

Back up an existing relay data file before the first run of this version. Existing score-only files can be read, but this version appends removal and clear-day records that older versions do not understand. Keep the complete log, including those records, and archive it between events. Clearing a board hides results while preserving recovery history in the log.

The relay validates score fields, filters initials, recognizes retries, limits request bodies and serves the game files. Its health endpoint reports connected boards and dropped live events. Field validation does not establish that a score was earned through normal play.

## JetBrains tools

| Tool | What is evidenced |
| --- | --- |
| IntelliJ IDEA | The committed `.idea/` files and `skyflick.iml` define Java 21 source and test roots, code style, the Booth inspection profile and the Booth Relay, Relay Tests and Game (local) run configurations. |
| Qodana Community for JVM | The recorded baseline runs used IntelliJ inspections on the Java relay. The history reports three findings in run 1, zero in run 2, one ignored-write-result finding in run 3, zero in run 4, and zero in run 5 on the current build. Those findings prompted work on stalled-board reporting, shutdown and score writes. [The run history](docs/qodana/README.md) identifies the commands and tool versions. |

Run 5 scanned this build's relay locally with the strict settings in `qodana.yaml`. The Qodana workflow skips with a notice while no project token is set. The JavaScript game was not analysed by those JVM inspections.

A hands-on IntelliJ IDEA session and a new video with a person playing are still to come. Neither is claimed here.

## Verification

Checks run on build 2026.12.14-4 (Dec 14 2026):

| Build 2026.12.14-4 | Result |
| --- | --- |
| Java relay checks (`javac -Xlint:all -Werror`) | 71 passed. |
| Node rules, game, store, offline and project checks | 72 passed. |
| Browser booth checks | 54 passed. |
| Qodana Community for JVM, strict settings | Run 5: 0 problems. |

Earlier results, kept for the record:

| Baseline at `288ce80`, build 2026.12.14-3 | Recorded result |
| --- | --- |
| Java relay checks | 45 passed, including a concurrent 500-score posting test. |
| Node rules, store and project checks | 38 passed. |
| Browser booth checks | 47 passed. |
| Scripted 30-minute soak | 36 flights started, zero reported faults and errors, 59.9 average frames per second in headless Chrome. |

The soak used a separate test leaderboard holding 2,000 generated records. Its raw output and machine details are in [docs/soak](docs/soak/). It tests repeated software use; it provides no player opinions or full-event reliability measurement.

Run the Node suite with `node --test`. The relay uses plain Java tests: compile `server/src` and `server/test` with `javac`, then run `java -cp out/main:out/test dev.skyflick.relay.RelayTest` (the Relay Tests run configuration does the same). `tools/booth_checks.py` drives a real browser through the booth and relay cases. `.github/workflows/tests.yml` is configured to run those suites on pushes and pull requests.

With a local server running, use `python3 tools/soak.py http://localhost:8000 --minutes 480 --out docs/soak/headless-480min.json` for the longer unattended check. For visible play on the actual booth PC, use `python3 tools/soak.py http://localhost:8000 --headed --minutes 60 --out docs/soak/booth-pc-60min.json`. Those are instructions for future runs, not results. Record the actual duration, build, hardware and failures before changing the evidence table.

## Credits and licence

Made by John K. The characters, artwork, effects and music are original and drawn or synthesized in code. No third-party art or audio assets are used.

MIT License. See [LICENSE](LICENSE).
