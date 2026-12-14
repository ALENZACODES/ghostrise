<p align="center"><img src="media/hero.png" alt="GHOSTRISE title screen: Nim the pilot, a happy cloud, a storm cloud and a gold comet over a neon sunset" width="100%"></p>

# GHOSTRISE

**Race the ghosts. Help the whole crowd climb.**

**A 45-second flick drill for fans in the Cloud9 booth line.** Pop happy clouds, grab gold comets and avoid storms. Every fan flies the same sky that day and races the ghosts of the pilots who flew it before them. Saved points also contribute to the climb, one shared altitude that includes scores outside the top ten. A second screen shows the chase and the climb to the people waiting.

| Try it | Link |
| --- | --- |
| Game | https://alenza.dev/ghostrise/ |
| Booth mode | https://alenza.dev/ghostrise/?booth |
| Second screen | https://alenza.dev/ghostrise/board.html |
| Demo video | https://youtu.be/Ix0ms0KJeWA |
| Event setup | [BOOTH.md](BOOTH.md) |

Built for Category 3 (Event Mini Game) of the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026. This checkout is build **2026.12.14-9**, using the `sky-v2` course rules. Check the build shown on the booth title screen when comparing the hosted game with this checkout.

GHOSTRISE was called SKYFLICK until build 2026.12.14-9. That build changes the name and the address only: old https://alenza.dev/skyflick/ links, challenge links and printed codes forward to https://alenza.dev/ghostrise/ with their sky and ghost intact, and the course rules, link format and saved scores stay as they were. To keep scores saved in a browser, storage keys and the relay's protocol name still use the old name, and the relay also accepts the old `SKYFLICK_STAFF_KEY`, `SKYFLICK_STATION_KEY` and `skyflick-scores.jsonl`.

<p align="center"><img src="media/ghostrise.gif" alt="A scripted run showing the three phases, initials entry and results" width="80%"></p>

The picture and animation were rendered from build 2026.12.14-9 by `tools/make_media.py` with a scripted player named BOT. They are demonstrations, not player-test evidence.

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

Mouse clicks and touch taps use the same controls. Initials can be tapped on the screen or typed; Enter saves. On the results, Enter or Space starts the next run and Escape returns to the title. M changes sound outside booth mode. Staff use `?booth&mute` for a quiet booth.

**Timing:** the active run lasts 45 seconds after a 2.4-second countdown. The run clock uses elapsed time, separately from the comet's visual slow motion. Hiding the game tab or resizing its play field cancels an active run without saving it. The next start uses the new dimensions. Countdown, initials and results take additional time; 45 seconds is the play duration, not total station occupancy.

**Flick time:** the FLICK phase records the interval from a cloud's first drawn frame to the click or tap timestamp. The results show its median and minimum, excluding intervals below 120 ms by a display rule. That threshold is a project choice. Browser, display and input-device latency affect the measurement, so compare runs on matching hardware. No improvement in another game has been measured.

## One sky, and everyone who flew it

The shared course and the ghost race are built around a line of people playing one after another.

**One sky a day.** The sky label is today's date unless staff choose one with `&sky=NAME`. With the `sky-v2` rules, the sky, phase and target number determine each planned starting position. Earlier clicks and occupied target positions do not choose another starting spot. Each phase has its own sequence, so more hits during FLICK do not advance the TRACK sequence. The sky also sets the storm schedule and comet paths. A fan can watch the station while waiting and learn the course.

**A board for that course.** Scores carry their sky label and rules version through local storage and the Java relay. The displayed board and race field use today's records with that same pair. Older scores without the pair remain retained and exportable, but do not enter the current board. A named final therefore has its own field without erasing the earlier scores.

**The ghost race.** Every saved run keeps its pace: the score at each fifteenth of the run. The next pilot races the compatible scores held by the browser when the run starts.

- One line under the score names the place, the next pilot ahead and the gap. A short tone plays on each new best place, and a different one when the run moves onto pace for first.
- A place is first called three seconds into the run. A ghost level with you stays ahead. The race uses the field captured at the start; scores arriving or being removed during play can change the saved board rank.
- On an empty board Nim, the host, sets a pace to the Jet Stream threshold (8,000 points), so the first pilot of the day still has someone to beat. Nim is never written to a leaderboard.
- The results name the next target and the gap, with equal scores called a tie. This gives the next run a specific target.

The CHALLENGE button copies a link that carries the run's sky, rules version and sampled pace. A compatible game can race that pace. A recorded link from another rules version does not enter a race as if it used the current course. Booth mode draws the link as a code on the results screen, and the second screen shows a warm-up code for the line. The codes are drawn by the game's own encoder and need no connection to display. A phone that scans one needs its own connection, and phone scores do not join the booth board.

What this does and does not claim:

- The planned anchors repeat for the same sky, phase, target number and play-field geometry. They do not make mouse and touch input, different screens or different frame rates equivalent. Live motion and the number of targets reached still depend on play. Use matching hardware and window sizes for a competition.
- A ghost is fifteen samples with straight lines between them, three seconds apart. It is a pace, not a replay of clicks. Shared links round intermediate samples to tens of points.
- The relay now preserves valid recorded pace. Missing, malformed or inconsistent pace uses a steady model to the score instead. The warm-up code and `?beat=` links are explicitly score targets using that model, rather than a recorded flight.
- Context tags and field validation do not prove that a score was earned. A controlled booth, matching stations and staff oversight remain necessary for a prize competition.

## The climb: a shared goal beside the ranking

A top-ten board shows ten scores, which can include several flights from one person. The climb also gives points below that list a visible contribution.

The climb adds up today's retained scores on this sky and rules. Layers sit at 50,000 and at every doubling after it.

| Layer | Reached at |
| --- | --- |
| CLOUD DECK | 50,000 |
| THUNDERHEADS | 100,000 |
| STRATOSPHERE | 200,000 |
| AURORA | 400,000 |
| LOW ORBIT | 800,000 |
| MOON | 1,600,000 |
| DEEP SKY 1, 2, 3 and on | 3,200,000 and every doubling after it |

The first layer needs 50,000 points. After each layer, reaching the next needs as many additional points as the threshold just reached. The number of flights and the time this takes depend on the scores and booth traffic. The thresholds are design choices to observe in the player trial.

- **On the second screen** a card shows the altitude, the next layer and a bar toward it. A flight in the air appears as a pink segment on top of the banked part, so the line can see a layer coming before the score is saved. At the 2,000-score limit the card labels that segment as a preview: the retained list after saving decides whether the layer is reached. When a saved flight reaches a layer, the card pulses and names the initials that took the booth there.
- **On a booth station** the title screen carries one line and a thin bar. The results show the change in the retained climb and the distance to the next layer. A layer crossed by that change has a sound of its own. At the storage limit, records can leave the sum during a save, so the change can be smaller than the flight's score or negative.
- **Nothing is stored for it.** The climb is worked out from the day's retained scores each time it is shown. A score that staff remove takes its lift with it. With a relay, each station and board adds up the finished scores it has synchronized and retained.

What this does and does not claim:

- The step, the doubling and the layer names are design choices in `js/rules.js`, like the title thresholds. Nobody has yet watched whether a line cares about them. That is a question for the player trial.
- The pilot named for a layer is the one whose saved flight crossed it, by the clock of the browser that saved it. It is a moment on the board, not a ranking. With several stations it depends on their clocks.
- The browser holds at most 2,000 scores across dates and courses. At that limit, saving a new score can remove another retained score. The climb follows the retained list and can fall when records leave it.
- Outside booth mode the game does not show the climb. A phone at home is not lifting a booth.

## Flight report

The three phases are three different jobs, so the results read them separately.

| Phase | What is read | Five pips at | One pip at |
| --- | --- | --- | --- |
| FLICK | Median flick time | 350 ms or less | over 700 ms |
| TRACK | Share of TRACK shots that landed | 90% or more | under 55% |
| STORM | Storms hit | none, with at least four pops | three or more |

Under the pips come accuracy, best combo, targets hit and fastest flick for the whole run, then one tip that names the weakest measured phase. A phase that was never reached is distinguished from a phase reached without a shot. The cut-offs are design choices in `js/rules.js`, like the title thresholds. They describe this run on this device. They are not a measured skill standard.

**Coming back.** When initials are saved again on the same day, sky and rules, the results add one line under the numbers, for example `FLIGHT 2 AS JET: +1,240 ON THE LAST ONE. FLICK 38 MS QUICKER.` It compares this flight with the last retained flight under those initials on this browser's board. Initials are not identity, so the line says "as JET", and two fans who share initials will see each other's flights. Synchronized records can also come from different stations. The comparison does not identify a person or device, and it establishes no training effect.

## The booth loop

| Booth need | What the game does |
| --- | --- |
| Start without an explanation | The title screen shows the targets, a short rule and who is in the race. Click or tap to start. |
| Give the turn stakes | Today's pilots on the same sky and rules are the race field. The countdown says how many, and the HUD names the one to chase. |
| Hand the station to the next fan | NEXT PILOT starts a new booth run with empty initials. An idle results screen returns to the title after 20 seconds. |
| Handle a walk-away | An untouched run returns to the title after eight seconds of play. After a player has clicked, ten seconds without input ends the run. An idle initials screen saves as `???` after 30 seconds. |
| Keep a rushed input on the right screen | Initials and results ignore input for their first 0.6 seconds. Repeated Enter events from a held key cannot save or start another turn. |
| Include scores outside the top ten | Retained scores contribute to the climb. The results show its change after a save and how far the next layer is. |
| Tell a returning fan what changed | A flight under initials already on today's board is compared with the last one: points up or down, flick quicker or slower. |
| Show the line what is happening | A second window shows the top scores, the current run on the same browser profile, its place on pace, a two-lane chase against the pilot it is closest to and the climb, with the flight in the air as a segment of its own. |
| Send the fan home with something | The results code carries the sky, rules and sampled pace to a compatible hosted game. Staff can hide it with `&noqr`. |
| Know how the booth is doing | Completed turns are logged with their outcome and time from the start action to a free station. The staff screen shows the counts, the median played turn and an estimated hourly pace, and exports the log and a plain-text day report. |
| Moderate the public board | Initials pass through a small word filter. Staff can remove a score the filter misses, clear a day and export CSV. |
| Recover after a connection problem | Relay stations queue unconfirmed scores and retry. The title screen reports connection, queue and storage problems. |

These are implemented behaviours. First-turn comprehension, staff workload and voluntary replays still need to be observed with people. The turn log now measures the timings that [the player-trial sheet](docs/PLAYER_TRIAL.md) asks for, so an observer can watch people instead of a stopwatch. It does not turn a bot run into an audience claim.

**Turn log:** a row is written when the station is released. It holds the start time, the outcome (saved, unnamed, untouched, no-hits, hidden or resized), seconds to the result screen, seconds until the station was free, the score, whether the next turn started straight from the results screen and whether the initials matched the save before. `saved` means a confirmed save, including blank or filtered initials; `unnamed` means the initials screen timed out and saved automatically. The repeat flag is a hint of a replay, not proof of one. The log stores no initials and retains at most 4,000 completed turns across dates and courses. An active turn, or a turn lost when its browser closes, has no completed row.

**Day report:** EXPORT DAY REPORT writes one text file with two explicit scopes. The station section counts retained, completed turns for the day across all skies and rules. It includes outcomes, the median played turn, the busiest hour by start time and handoffs straight from a results screen. Its estimated turns per hour divides an hour by that median and assumes continuous play with no gaps; it is not observed throughput. The board section uses retained scores for the selected day, sky and rules, including scores synchronized from other stations. It lists score statistics, repeated-initials comparisons and the climb with the initials that reached each layer. The report states the storage limits. These are record counts, and a report from scripted play describes the script.

## The second screen

Open `board.html` in another window of the **same browser profile and origin** as one play window. It shows today's top scores on its selected sky and rules, the latest compatible result and a NOW FLYING row for a compatible local run. The live row moves with its place against the captured race field. Once the score is saved, the board ranks it against the records it currently holds. A live row can occupy one of the ten display rows; the screen is not always showing ten finished scores plus a live run.

The card beside the list shows the chase: the rival's score at this moment of its own run above the pilot's score now, with the gap in points. Under it sits the climb, described above. Below that, a warm-up code opens the selected sky with the best compatible score as a model-pace target. It is labeled as a score target. `board.html?noqr` hides the code.

A call to action and the day's flight count and fastest flick take whatever room is left under the code. While a flight and its chase fill the column, those two lines step aside whole. No card in that column is cut, at any of the screen sizes the browser checks open.

The Java relay shares **finished scores and their recorded pace** across different machines. The in-progress live row and the chase follow the game on the same browser profile as the board. They do not follow every remote station.

`board.html?staff` adds buttons to export CSV, export the turn log, export the day report, clear all skies today, remove displayed scores or remove the latest result even when it is outside the top ten. **CLEAR ALL SKIES TODAY** and Shift+R remove all retained sky and rules groups for that date, not just the displayed course. E exports scores. The staff view replaces the warm-up code with six numbers from the local turn log: completed turns today, the median played turn, completed turns started in the last 60 minutes, estimated turns an hour at that median, handoffs straight from a results screen and turns released without a score. Those counts include every sky and rules group at this station. Score exports include all retained contexts for the date, with sky and rules columns; older untagged records have blank values. The title and results screens show as many leaderboard rows as fit, while the dedicated board has room for ten. The board's stored-score count is subject to the browser's 2,000-record cap.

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
java -cp out/main dev.ghostrise.relay.Relay --port 8090 --web . --data ghostrise-scores.jsonl
```

These compile commands use a Unix shell. The committed IntelliJ IDEA run configurations provide another route. Event staff can use the prepared booth kit: `bash tools/build_kit.sh` builds `dist/ghostrise-booth.zip`, including launchers for Windows, macOS and Linux. The kit needs Java 21 at the venue. The tagged-release workflow is configured to attach it to a release.

The relay prints the play, big-screen and staff links. `GHOSTRISE_STATION_KEY` restricts score posting to clients given the station key. `GHOSTRISE_STAFF_KEY` enables removals and day resets. Use a booth-controlled network and matching play stations for a competition. The station key controls posting access; submitted scores are still calculated by the client.

Links that change a station: `?booth` (booth mode), `&mute` (no sound), `&sky=NAME` (a named sky instead of today's, the same on every station and on the board link), `&noqr` (no take-home code). A recorded challenge link includes `sky`, `rules` and `ghost`; booth mode ignores the ghost. Keep the same sky on every station and board participating in a round.

## Offline setup and recovery

For one PC, open the hosted game and board online, wait for offline preparation, then disconnect and reload **both** pages before the event. Keep one play window and one board in the same normal browser profile. [BOOTH.md](BOOTH.md) has the staff checklist.

The service worker caches a complete build. A new build waits for the current pages to close before taking over, so an active booth does not mix old and new modules. Update between sessions while online, close every game and board window, reopen them, confirm the build and repeat the offline reload check.

Remote stations served over plain HTTP need the relay laptop available to load or reload the game. An already-loaded station can keep playing through a relay outage and queue its scores. A local network is required for a relay booth; internet access is not.

Scores, pending uploads and the turn log use browser storage. If the browser refuses writes, the current tab keeps them in memory and shows a warning. The game results offer a CSV export for that case; export before closing or reloading the tab. A local save and a confirmed relay upload are separate statuses. Clearing browser data can remove local scores, queued uploads and the turn log. Use one play window per profile; local storage does not provide a transaction across simultaneous play windows.

## Architecture

| Part | Role |
| --- | --- |
| `js/game.js`, `js/art.js` | Canvas game loop, screens, input, booth handoffs, the race line and original code-drawn characters and scenery. |
| `js/rules.js` | Pure functions: scoring, phases, titles, the sky, pace and race places, the flight report, the climb, returning initials, the take-home code format and the initials filter. |
| `js/audio.js` | Sound effects and music synthesized through Web Audio. |
| `js/store.js`, `js/board.js` | Browser leaderboard, local live messages, the chase and climb display, staff actions and optional relay synchronization. |
| `js/turns.js` | Turn log for one play station, and the plain-text day report. |
| `js/qr.js` | The code encoder: byte mode, versions 1 to 10, with its own Reed-Solomon arithmetic. No library. |
| `sw.js`, `js/build.js` | Complete-build offline cache, visible build label and the public address used in codes. |
| `server/` | Java 21 relay using only the JDK: HTTP, virtual threads, Server-Sent Events and an append-only event log. |

A score record holds only flat values, because the relay's parser accepts strings and numbers. The pace is one short text field. The relay validates and preserves it with the sky and rules version when it saves, broadcasts and restores a score. Older log entries remain readable without being assigned a course they never recorded.

The browser holds at most 2,000 leaderboard records. It protects today's best ten in each sky and rules group before filling the remaining space with recent scores. The overall cap still applies if those groups fill it. The current course is selected from that retained list. Counts, averages and CSV exports describe those retained records. The relay keeps the full event log and publishes a bounded score snapshot with completeness information and staff-removal records, so reconnecting screens can apply missed removals. Filtering by sky and rules happens before the snapshot limit. A score or staff mutation reaches the log before it changes the relay's in-memory board. The relay requests that log writes be forced to storage before acknowledging them. This improves restart recovery; it cannot guarantee against every disk or power failure.

Back up an existing relay data file before the first run of this version. Existing score-only files can be read, but this version appends removal and clear-day records that older versions do not understand. Keep the complete log, including those records, and archive it between events. Clearing a board hides results while preserving recovery history in the log.

The relay validates score fields, filters initials, recognizes retries, limits request bodies and serves the game files. Its health endpoint reports connected boards and dropped live events. Field validation does not establish that a score was earned through normal play.

## JetBrains tools

| Tool | What is evidenced |
| --- | --- |
| IntelliJ IDEA | The committed `.idea/` files and `ghostrise.iml` define Java 21 source and test roots, code style, the Booth inspection profile and the Booth Relay, Relay Tests and Game (local) run configurations. |
| Qodana Community for JVM | The recorded baseline runs used IntelliJ inspections on the Java relay. The history reports three findings in run 1, zero in run 2, one ignored-write-result finding in run 3, zero in run 4, zero in run 5, zero in run 6 and zero in run 7 on build 2026.12.14-6. Those findings prompted work on stalled-board reporting, shutdown and score writes. [The run history](docs/qodana/README.md) identifies the commands and tool versions. |

Run 7 inspected the Java relay in build 2026.12.14-6, which changed the relay's score format, with the strict settings in `qodana.yaml` and reported 0 problems. Builds 2026.12.14-7 and 2026.12.14-8 change no Java source, so run 7 is still the scan of the relay in this checkout. The Qodana workflow skips with a notice while no project token is set. Those JVM inspections do not analyse the JavaScript game.

## Verification

Run the Node suite with `node --test`. It covers the rules, the sky, pace and race places, the flight report, the climb, returning initials, the code encoder (read back by a small reader written for the test), the turn log and day report, the game's control flow, the leaderboard screen's logic, the store and the offline worker.

One of those tests is a booth day on a stepped clock. The bot that `tools/soak.py` drives in a real browser plays in Node instead: it taps and walks away, leaves the initials screen alone, double-clicks SAVE SCORE and lets the results time out. The test fails on any fault, on initials or a result left for the next fan, on a played flight missing from the board and on a turn missing from the log. It runs one simulated hour by default and a full day with `GHOSTRISE_DAY_HOURS=8 node --test test/game.test.mjs`. Drawing and sound are replaced by doubles there, so it checks the loop's state from one fan to the next. It says nothing about frame rate or memory in a browser; the soak does that.

The relay uses plain Java tests: compile `server/src` and `server/test` with `javac`, then run `java -cp out/main:out/test dev.ghostrise.relay.RelayTest` (the Relay Tests run configuration does the same). Add `--no-server` for checks that do not open a listening socket; that subset does not test HTTP or live network delivery. `tools/booth_checks.py` drives a real browser through the booth, race, climb, board and relay cases. `.github/workflows/tests.yml` is configured to run those suites on pushes and pull requests.

Build 2026.12.14-8 fixes held-key handoffs, tie labels, the climb's change when a save removes older records, and the scope of staff counts and reports. Its regression cases cover those behaviours. It retains `sky-v2` and the unchanged Java relay.

Five tests were added after those results were recorded: taps during the countdown, the booth's sound controls, Escape on the results, the staff reset shortcut on a public board, and the staff button names in the booth guide. They change no game, page, style, worker or relay file, so the build label stays 2026.12.14-8. The relay suite and the browser checks were run again with them and gave the same counts; no game file changed, so the soak was not repeated and its row below still describes this checkout.

Build 2026.12.14-9 renames the game to GHOSTRISE, moves it to https://alenza.dev/ghostrise/, renames the Java package to `dev.ghostrise.relay` and lets the relay read the old key and score file names. The course rules, take-home link format and score storage are unchanged.

Results for build 2026.12.14-9 (Dec 14 2026):

| Build 2026.12.14-9 | Result |
| --- | --- |
| Node checks (`GHOSTRISE_DAY_HOURS=8 node --test`) | 202 passed, 0 failed on Node v24.22.3. The eight-hour booth day gave the same counts as build 8: 587 flights, 519 saved scores, 0 faults, median turn 49 s. |
| Java relay checks, full suite including HTTP and live events (`javac --release 21 -Xlint:all -Werror`) | 92 passed, 0 failed. |
| Browser booth checks (`tools/booth_checks.py` against a web server and a running relay, including the offline and relay checks) | 82 passed, 0 failed. |
| Qodana Community for JVM (run 8, local CLI, `qodana.yaml` settings) | 0 problems, with the Java sources in the renamed package. |
| Scripted 10-minute soak | Not repeated. The rename changes text, names and addresses, not the game loop; the build 8 soak below is the latest. |

Results for build 2026.12.14-8 (Dec 14 2026):

| Build 2026.12.14-8 | Result |
| --- | --- |
| Node checks (`GHOSTRISE_DAY_HOURS=8 node --test`) | 202 passed, 0 failed on Node v24.22.3, with the five added tests. Before them, 197 passed at commit `f7132a6`. |
| Booth day within that suite, eight simulated hours | 587 flights started, 519 saved scores, 67 walk-aways, 44 abandoned initials screens, 86 double-clicks on SAVE SCORE, 70 idle resets, 0 faults, median played turn 49 s, the same in both runs. Drawing and sound were replaced by test doubles. |
| Java relay checks, full suite including HTTP and live events (`javac --release 21 -Xlint:all -Werror`) | 92 passed. The Java sources are unchanged since build 6. |
| Browser booth checks (`tools/booth_checks.py` against a web server and a running relay, including the offline and relay checks) | 82 passed, 0 failed. |
| Qodana Community for JVM | No new run. The Java sources are unchanged, so run 7 is the latest scan. |
| Scripted 10-minute soak, booth mode, 1920x1080 window, 2,000 scores on this sky's board (so 2,000 ghosts in each race) | 14 flights started, 11 saved, 0 faults, 0 script errors, 49.8 average frames per second (median frame 17 ms, 95th percentile 33 ms, 5.2% of frames over 33 ms), heap after collection 1.3 to 3.4 MB. Headless Chrome with no GPU, so every frame was drawn in software at full HD. |

The complete Node output is kept for both runs, with every test and the stepped-clock result: [202 tests](docs/checks/2026-12-14-node-build8-202-tests.txt) and [the earlier 197](docs/checks/2026-12-14-node-build8.txt).

Recorded results for build 2026.12.14-7, commit `1602bb7` (Dec 14 2026). That build changed JavaScript, the leaderboard page and its styles, with no Java source changes.

| Build 2026.12.14-7 | Result |
| --- | --- |
| Node checks (`node --test`), which include a one-hour booth day on a stepped clock | 183 passed. |
| Booth day on a stepped clock, eight simulated hours (`GHOSTRISE_DAY_HOURS=8`) | 587 flights started, 519 scores saved, 67 walk-aways, 44 abandoned initials screens, 86 double-clicks on SAVE SCORE, 70 idle resets, 0 faults, median turn 49 s. It runs in Node with drawing replaced by doubles, so no frame was drawn. |
| Java relay checks, full suite including HTTP and live events (`javac --release 21 -Xlint:all -Werror`) | 92 passed. The Java sources are unchanged since build 6. |
| Browser booth checks (`tools/booth_checks.py` against a web server and a running relay, including the offline and relay checks) | 82 passed, 0 failed. |
| Qodana Community for JVM | No new run. The Java sources are unchanged, so run 7 is the latest scan. |
| Scripted 10-minute soak, booth mode, 1920x1080 window, 2,000 scores on this sky's board (so 2,000 ghosts in each race) | 12 flights started, 10 saved, 0 faults, 0 script errors, 50.7 average frames per second (median frame 17 ms, 95th percentile 33 ms, 4.5% of frames over 33 ms), heap after collection 1.3 to 3.4 MB. Headless Chrome with no GPU, so every frame was drawn in software at full HD. |

Results for build 2026.12.14-6 (Dec 14 2026):

| Build 2026.12.14-6 | Result |
| --- | --- |
| Java relay checks, full suite including HTTP and live events (`javac --release 21 -Xlint:all -Werror`) | 92 passed. |
| Node checks | 156 passed. |
| Browser booth checks | 69 passed. |
| Qodana Community for JVM, strict settings | Run 7: 0 problems. |
| Scripted 10-minute soak, booth mode, 2,000 scores on this sky's board (so 2,000 ghosts in each race) | 14 flights started, 11 saved, 0 faults, 0 script errors, 59.7 average frames per second, heap after collection 1.3 to 2.8 MB. |

Earlier results, kept for the record:

| Build 2026.12.14-5 | Result |
| --- | --- |
| Java relay checks (`javac -Xlint:all -Werror`) | 71 passed. |
| Node checks (rules, sky, race, flight report, code encoder, turn log, game, store, offline, project) | 127 passed. |
| Browser booth checks | 67 passed. |
| Qodana Community for JVM, strict settings | Run 6: 0 problems. |
| Scripted 10-minute soak, booth mode, 2,000 scores on today's board (so 2,000 ghosts in each race) | 13 flights started, 10 saved, 0 faults, 0 script errors, 59.6 average frames per second, heap after collection 1.2 to 2.7 MB. |

The build 5 soak shared the machine with a media render for part of its run. Both 10-minute soaks are short; they show the ghost race holding up with a full board and do not replace the longer runs below.

| Build 2026.12.14-4 | Recorded result |
| --- | --- |
| Java relay checks (`javac -Xlint:all -Werror`) | 71 passed. This result applies to that build. |
| Node rules, game, store, offline and project checks | 72 passed. |
| Browser booth checks | 54 passed. |
| Qodana Community for JVM, strict settings | Run 5: 0 problems. |

| Baseline at `288ce80`, build 2026.12.14-3 | Recorded result |
| --- | --- |
| Java relay checks | 45 passed, including a concurrent 500-score posting test. |
| Node rules, store and project checks | 38 passed. |
| Browser booth checks | 47 passed. |
| Earlier scripted 30-minute soak, build 2026.12.14-2 | 36 flights started, zero reported faults and errors, 59.9 average frames per second in headless Chrome. |

The earlier 30-minute soak used a separate test leaderboard holding 2,000 generated records. Its raw output and machine details are in [docs/soak](docs/soak/). It tests repeated software use; it provides no player opinions or full-event reliability measurement. It predates the ghost race; the later 10-minute runs cover that.

With a local server running, use `python3 tools/soak.py http://localhost:8000 --minutes 480 --out docs/soak/headless-480min.json` for the longer unattended check. For visible play on the actual booth PC, use `python3 tools/soak.py http://localhost:8000 --headed --minutes 60 --out docs/soak/booth-pc-60min.json`. Those are instructions for future runs, not results. Record the actual duration, build, hardware and failures before changing the evidence table.

## Credits and licence

Made by John K. The characters, artwork, effects, music and the take-home codes are original and drawn or synthesized in code. The game runtime uses no third-party art, audio or libraries.

MIT License. See [LICENSE](LICENSE).
