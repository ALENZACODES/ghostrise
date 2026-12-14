<p align="center"><img src="media/hero.png" alt="SKYFLICK title screen: Nim the pilot, a happy cloud, a storm cloud and a gold comet over a neon sunset" width="100%"></p>

# SKYFLICK

**A 45-second flick drill for fans in the Cloud9 booth line.** Pop happy clouds, grab gold comets and avoid storms. Every fan flies the same sky that day and races the ghosts of the pilots who flew it before them. A second screen shows the chase to the people waiting.

| Try it | Link |
| --- | --- |
| Game | https://alenza.dev/skyflick/ |
| Booth mode | https://alenza.dev/skyflick/?booth |
| Second screen | https://alenza.dev/skyflick/board.html |
| Event setup | [BOOTH.md](BOOTH.md) |

Built for Category 3 (Event Mini Game) of the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026. This is build **2026.12.14-5**. Check the build shown on the booth title screen when comparing the hosted game with this checkout.

<p align="center"><img src="media/skyflick.gif" alt="A scripted run showing the three phases, initials entry and results" width="80%"></p>

The picture and animation show build 2026.12.14-5. They were rendered by `tools/make_media.py` with a scripted player named BOT. They are demonstrations, not player-test evidence.

## How to play

| Phase | Time | What happens |
| --- | --- | --- |
| FLICK | 0 to 15 seconds | One happy cloud at a time. Faster pops score more. |
| TRACK | 15 to 30 seconds | Two moving clouds. Follow each one before clicking. |
| STORM | 30 to 45 seconds | Storm clouds join the targets. Hitting one costs 300 points and resets the combo. |

- Every five successful hits raises the multiplier by 0.5, up to x4. An empty click or an expired happy cloud resets the combo.
- Four gold comets cross the sky during a full run. Each scores 500 points times the current multiplier. Letting one escape costs nothing.
- Happy clouds and comets take priority if hit areas overlap. Storms have a smaller hit area and a short fade-in before they can be hit.
- Enter up to three initials, then see your place, a flight report for the three phases and one tip for the next run.

Mouse clicks and touch taps use the same controls. Initials can be tapped on the screen or typed; Enter saves. M changes sound outside booth mode. Staff use `?booth&mute` for a quiet booth.

**Timing:** the active run lasts 45 seconds after a 2.4-second countdown. The run clock uses elapsed time, separately from the comet's visual slow motion. Hiding the game tab cancels the unfinished run without saving it. This prevents a paused tab from extending a competitive turn.

**Flick time:** the FLICK phase records the interval from a cloud's first drawn frame to the click or tap timestamp. The results show its median and minimum, excluding intervals below 120 ms by a display rule. That threshold is a project choice. Browser, display and input-device latency affect the measurement, so compare runs on matching hardware. No improvement in another game has been measured.

## One sky, and everyone who flew it

Two things set SKYFLICK apart from a plain aim drill. Both exist because a booth is a line of people playing one after another.

**One sky a day.** A sky label decides where each cloud and storm appears, when storms arrive and how the comets cross. The label is today's date unless staff choose one with `&sky=NAME`. Play never draws on chance for any of it, so the tenth cloud of the day is in the same place for every pilot, however fast they popped the nine before it. A leaderboard with a prize on it then compares like with like. A fan can also watch the station while waiting and learn the sky.

**The ghost race.** Every saved run keeps its pace: the score at each fifteenth of the run. The next pilot starts last and races all of them.

- One line under the score names the place, the next pilot ahead and the gap. A short tone plays on each new best place, and a different one when the run moves onto pace for first.
- A place is first called three seconds into the run. At the end it equals the rank the board gives, because a ghost level with you stays ahead, the same tie rule the board uses.
- On an empty board Nim, the host, sets a pace to the Jet Stream threshold (8,000 points), so the first pilot of the day still has someone to beat. Nim is never written to a leaderboard.
- The results name the next target, for example the pilot just ahead and by how much. That is the reason to queue again.

The same pieces travel. The CHALLENGE button copies a link that carries the run's sky and its ghost, so a friend races that exact run. Booth mode draws the link as a code on the results screen, and the second screen shows a warm-up code for the line. The codes are drawn by the game's own encoder and need no connection to display. A phone that scans one needs its own connection, and phone scores do not join the booth board.

What this does and does not claim:

- The same sky means the same list of spots as fractions of the play field. Stations with the same window size get the same layout. A different window size gets the same list scaled to it, and the game may then pick a different spot from the list where two clouds would otherwise sit too close.
- A ghost is fifteen samples with straight lines between them, three seconds apart. It is a pace, not a replay of clicks.
- A score that reached this browser through the relay, or from a build before this one, has no samples. Its ghost flies a steady model pace to that score: a pilot who pops a cloud every 0.75 seconds and takes every comet, scored by the game's own rules. The warm-up code and the older `?beat=` link use the same model.

## Flight report

The three phases are three different jobs, so the results read them separately.

| Phase | What is read | Five pips at | One pip at |
| --- | --- | --- | --- |
| FLICK | Median flick time | 350 ms or less | over 700 ms |
| TRACK | Share of TRACK shots that landed | 90% or more | under 55% |
| STORM | Storms hit | none, with at least four pops | three or more |

Under the pips come accuracy, best combo, targets hit and fastest flick for the whole run, then one tip that names the weakest phase the pilot actually flew. The cut-offs are design choices in `js/rules.js`, like the title thresholds. They describe this run on this device. They are not a measured skill standard.

## The booth loop

| Booth need | What the game does |
| --- | --- |
| Start without an explanation | The title screen shows the targets, a short rule and who is in the race. Click or tap to start. |
| Give the turn stakes | Today's pilots are ghosts in every run. The countdown says how many, and the HUD names the one to chase. |
| Hand the station to the next fan | NEXT PILOT starts a new booth run with empty initials. An idle results screen returns to the title after 20 seconds. |
| Handle a walk-away | An untouched run returns to the title after eight seconds of play. After a player has clicked, ten seconds without input ends the run. An idle initials screen saves as `???` after 30 seconds. |
| Keep a rushed click on the right screen | Initials and results ignore input for their first 0.6 seconds, so the last shot or a double-click cannot skip the result. |
| Show the line what is happening | A second window shows the top scores, the current run on the same browser profile, its place on pace and a two-lane chase against the pilot it is closest to. |
| Send the fan home with something | The results screen draws a code for the run. Scanned, it opens the hosted game on the same sky with that run as the ghost. Staff can hide it with `&noqr`. |
| Know how the booth is doing | Each turn is logged with its outcome and its time from the start action to a free station. The booth title and the staff screen show turns today and the median turn, and staff can export the log. |
| Moderate the public board | Initials pass through a small word filter. Staff can remove a score the filter misses, clear a day and export CSV. |
| Recover after a connection problem | Relay stations queue unconfirmed scores and retry. The title screen reports connection, queue and storage problems. |

These are implemented behaviours. First-turn comprehension, staff workload and voluntary replays still need to be observed with people. The turn log now measures the timings that [the player-trial sheet](docs/PLAYER_TRIAL.md) asks for, so an observer can watch people instead of a stopwatch. It does not turn a bot run into an audience claim.

**Turn log:** it holds the start time, the outcome (saved, unnamed, untouched, no-hits or hidden), seconds to the result screen, seconds until the station was free, the score, whether the next turn started straight from the results screen and whether the initials matched the save before. That last flag is a hint of a replay, not proof of one. The log stores no initials. It belongs to one play window and stays in that browser until staff export it.

## The second screen

Open `board.html` in another window of the **same browser profile and origin** as one play window. It shows today's top scores, the latest result and a NOW FLYING row for that local run. Once places are being called, the live row sits where the run's pace would finish, so it moves up and down the list during the run and settles on its real rank at the end. A live row can occupy one of the ten display rows; the screen is not always showing ten finished scores plus a live run.

The card beside the list shows the chase: the rival's score at this moment of its own run above the pilot's score now, with the gap in points. Below it, a warm-up code opens the hosted game on today's sky with the best score so far as the ghost. `board.html?noqr` hides the code.

The Java relay shares **finished scores** across different machines. The in-progress live row and the chase follow the game on the same browser profile as the board. They do not follow every remote station.

`board.html?staff` adds buttons to export CSV, export the turn log, clear today, remove displayed scores or remove the latest result even when it is outside the top ten. Shift+R and E provide clear and export shortcuts. The staff view replaces the warm-up code with the turn log of the play window in that profile. Exports contain the scores currently held by that browser. The title and results screens show as many leaderboard rows as fit, while the dedicated board has room for ten. The board's stored-score count is subject to the browser's 2,000-record cap.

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

Links that change a station: `?booth` (booth mode), `&mute` (no sound), `&sky=NAME` (a named sky instead of today's, the same on every station and on the board link), `&noqr` (no take-home code). A challenge link uses `?sky=` and `?ghost=`; booth mode ignores the ghost.

## Offline setup and recovery

For one PC, open the hosted game and board online, wait for offline preparation, then disconnect and reload **both** pages before the event. Keep one play window and one board in the same normal browser profile. [BOOTH.md](BOOTH.md) has the staff checklist.

The service worker caches a complete build. A new build waits for the current pages to close before taking over, so an active booth does not mix old and new modules. Update between sessions while online, close every game and board window, reopen them, confirm the build and repeat the offline reload check.

Remote stations served over plain HTTP need the relay laptop available to load or reload the game. An already-loaded station can keep playing through a relay outage and queue its scores. A local network is required for a relay booth; internet access is not.

Scores, pending uploads and the turn log use browser storage. If the browser refuses writes, the current tab keeps them in memory and shows a warning. The game results offer a CSV export for that case; export before closing or reloading the tab. A local save and a confirmed relay upload are separate statuses. Clearing browser data can remove local scores, queued uploads and the turn log. Use one play window per profile; local storage does not provide a transaction across simultaneous play windows.

## Architecture

| Part | Role |
| --- | --- |
| `js/game.js`, `js/art.js` | Canvas game loop, screens, input, booth handoffs, the race line and original code-drawn characters and scenery. |
| `js/rules.js` | Pure functions: scoring, phases, titles, the sky, pace and race places, the flight report, the take-home code format and the initials filter. |
| `js/audio.js` | Sound effects and music synthesized through Web Audio. |
| `js/store.js`, `js/board.js` | Browser leaderboard, local live messages, the chase display, staff actions and optional relay synchronization. |
| `js/turns.js` | Turn log for one play station. |
| `js/qr.js` | The code encoder: byte mode, versions 1 to 10, with its own Reed-Solomon arithmetic. No library. |
| `sw.js`, `js/build.js` | Complete-build offline cache, visible build label and the public address used in codes. |
| `server/` | Java 21 relay using only the JDK: HTTP, virtual threads, Server-Sent Events and an append-only event log. |

A score record holds only flat values, because the relay's parser accepts strings and numbers. The pace is therefore stored as one short text field. The relay ignores that field and its code is unchanged in this build, so a run's samples stay on the station that flew it and on a board in the same browser profile.

The browser holds at most 2,000 leaderboard records, retaining today's best ten and filling the remaining space with recent scores. Counts, averages and CSV exports describe those retained records. The relay keeps the full event log and publishes a bounded score snapshot with completeness information and staff-removal records, so reconnecting screens can apply missed removals. A score or staff mutation reaches the log before it changes the relay's in-memory board. The relay requests that log writes be forced to storage before acknowledging them. This improves restart recovery; it cannot guarantee against every disk or power failure.

Back up an existing relay data file before the first run of this version. Existing score-only files can be read, but this version appends removal and clear-day records that older versions do not understand. Keep the complete log, including those records, and archive it between events. Clearing a board hides results while preserving recovery history in the log.

The relay validates score fields, filters initials, recognizes retries, limits request bodies and serves the game files. Its health endpoint reports connected boards and dropped live events. Field validation does not establish that a score was earned through normal play.

## JetBrains tools

| Tool | What is evidenced |
| --- | --- |
| IntelliJ IDEA | The committed `.idea/` files and `skyflick.iml` define Java 21 source and test roots, code style, the Booth inspection profile and the Booth Relay, Relay Tests and Game (local) run configurations. |
| Qodana Community for JVM | The recorded baseline runs used IntelliJ inspections on the Java relay. The history reports three findings in run 1, zero in run 2, one ignored-write-result finding in run 3, zero in run 4, zero in run 5 and zero in run 6 on build 2026.12.14-5. Those findings prompted work on stalled-board reporting, shutdown and score writes. [The run history](docs/qodana/README.md) identifies the commands and tool versions. |

Run 6 scanned this build locally with the strict settings in `qodana.yaml` and found 0 problems. The Qodana workflow skips with a notice while no project token is set. The JavaScript game was not analysed by those JVM inspections.

A hands-on IntelliJ IDEA session and a new video with a person playing are still to come. Neither is claimed here.

## Verification

Run the Node suite with `node --test`. It covers the rules, the sky, pace and race places, the flight report, the code encoder (read back by a small reader written for the test), the turn log, the game's control flow, the store and the offline worker. The relay uses plain Java tests: compile `server/src` and `server/test` with `javac`, then run `java -cp out/main:out/test dev.skyflick.relay.RelayTest` (the Relay Tests run configuration does the same). `tools/booth_checks.py` drives a real browser through the booth, race, board and relay cases. `.github/workflows/tests.yml` is configured to run those suites on pushes and pull requests.

Results for build 2026.12.14-5 (Dec 14 2026):

| Build 2026.12.14-5 | Result |
| --- | --- |
| Java relay checks (`javac -Xlint:all -Werror`) | 71 passed. |
| Node checks (rules, sky, race, flight report, code encoder, turn log, game, store, offline, project) | 127 passed. |
| Browser booth checks | 67 passed. |
| Qodana Community for JVM, strict settings | Run 6: 0 problems. |
| Scripted 10-minute soak, booth mode, 2,000 scores on today's board (so 2,000 ghosts in each race) | 13 flights started, 10 saved, 0 faults, 0 script errors, 59.6 average frames per second, heap after collection 1.2 to 2.7 MB. |

The 10-minute soak is short and shared the machine with a media render for part of its run. It shows the ghost race holding up with a full board; it is not a substitute for the longer runs below.

Earlier results, kept for the record:

| Build 2026.12.14-4 | Recorded result |
| --- | --- |
| Java relay checks (`javac -Xlint:all -Werror`) | 71 passed. The relay sources are unchanged since. |
| Node rules, game, store, offline and project checks | 72 passed. |
| Browser booth checks | 54 passed. |
| Qodana Community for JVM, strict settings | Run 5: 0 problems. |

| Baseline at `288ce80`, build 2026.12.14-3 | Recorded result |
| --- | --- |
| Java relay checks | 45 passed, including a concurrent 500-score posting test. |
| Node rules, store and project checks | 38 passed. |
| Browser booth checks | 47 passed. |
| Scripted 30-minute soak | 36 flights started, zero reported faults and errors, 59.9 average frames per second in headless Chrome. |

The soak used a separate test leaderboard holding 2,000 generated records. Its raw output and machine details are in [docs/soak](docs/soak/). It tests repeated software use; it provides no player opinions or full-event reliability measurement. It predates the ghost race; the 10-minute run above covers that.

With a local server running, use `python3 tools/soak.py http://localhost:8000 --minutes 480 --out docs/soak/headless-480min.json` for the longer unattended check. For visible play on the actual booth PC, use `python3 tools/soak.py http://localhost:8000 --headed --minutes 60 --out docs/soak/booth-pc-60min.json`. Those are instructions for future runs, not results. Record the actual duration, build, hardware and failures before changing the evidence table.

## Credits and licence

Made by John K. The characters, artwork, effects, music and the take-home codes are original and drawn or synthesized in code. No third-party art, audio or libraries are used.

MIT License. See [LICENSE](LICENSE).
