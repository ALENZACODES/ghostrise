# GHOSTRISE at your booth

A fan starts a 45-second run, enters initials and sees their score, their place and a short flight report. Each race uses today's retained runs on the same sky and course rules. Saved points contribute to the climb, one shared altitude drawn from those records. NEXT PILOT starts with empty initials; leaving the results alone returns the game to its title. A second window follows the local run and shows the chase and the climb to the line.

This guide describes build **2026.12.14-9**, course rules `sky-v2`. The README lists which checks ran on which build. Its relay, browser and 10-minute soak results for build 8 come from automated runs on a cloud machine, not from booth hardware. Check the current build on the intended hardware before opening the station.

## Pick a setup

| | One PC, two monitors | Several stations, one big screen |
| --- | --- | --- |
| Equipment | PC with Chrome or Edge and a second monitor | Laptop with Java 21, play stations and a browser on the big screen |
| Connection | None after offline preparation and a successful reload check | A local booth network and the relay laptop; internet is not required |
| Scores | Browser storage on the PC | Local queues on stations and a score log on the relay laptop |
| Live display | Current local run, its chase and finished scores | Finished scores from every connected station |
| The climb | Retained scores in this browser for the day, sky and rules | Compatible finished scores the board has synchronized and retained |
| Ghosts | Today's compatible retained runs, with recorded pace when valid | Compatible finished runs from connected stations, including valid recorded pace |

Use one play window per browser profile. For a competition, keep the same sky and rules on every station and use matching screens, window sizes and input devices. The course repeats planned starting positions. It does not make phones, mouse stations or different frame rates equivalent. Changing the play field during active play cancels that run.

## One PC, two monitors

1. While online, open `https://alenza.dev/ghostrise/?booth` in a normal browser profile.
2. Open `https://alenza.dev/ghostrise/board.html` in a second window of that same profile and move it to the other monitor. Use F11 for the board.
3. Wait for offline preparation. Check the build on the game title, confirm matching course labels on both windows and check for storage warnings.
4. Disconnect the internet and reload both windows. Play a turn, save it and confirm that it appears on the board. Restore the connection only if needed to finish preparation.

Keep both windows open during the event. Avoid private or guest profiles, and do not clear browser data. The first click or tap requests fullscreen for the game when the browser permits it.

For a newer build, update between sessions while online: close every game and board window, reopen them, check the build and repeat step 4. An active session keeps its current cached build.

No internet even during preparation? Use the booth kit on this PC and open the localhost links printed by its launcher.

## Several stations

1. Prepare the `ghostrise-booth.zip` kit using the README instructions. Back up any existing relay score file before using this version. On the relay laptop, install Java 21, unzip the kit and open `start-booth.bat` on Windows, `start-booth.command` on macOS or `start-booth.sh` on Linux.
2. Open the printed **Play stations** link on each station, **Big screen** on the TV and **Staff screen** on the staff device. Check that every component is the current build and uses the same sky and rules. An older relay can discard fields the new course needs.
3. Test a saved score from each station. Keep the laptop awake and leave its launcher window open.

Use the booth's own network. The launchers have two optional settings: `GHOSTRISE_STATION_KEY` restricts who can post scores, and `GHOSTRISE_STAFF_KEY` enables staff removals and resets. Set both before opening the links. Keep the station link with its key for staff setup.

Stations can play through a relay outage once loaded. They retry queued scores when the relay returns. A remote station cannot load or reload the game while the relay laptop is unreachable. Synchronize the booth machines' clocks before play; day boundaries, the day's sky and clear-day cutoffs use those clocks.

The big screen receives saved results from remote stations. Its moving NOW FLYING row and the chase are for a game in the same browser profile as that board.

## The sky, the ghosts and the codes

- **The sky** defaults to the date. For a separate round, add `sky=FINALS` to each station and board URL, using `?` for the first parameter and `&` after existing parameters. The board groups today's scores by that sky and the `sky-v2` rules. A new label does not prove nobody has practised it, so choose the competition format deliberately.
- **Ghosts** are compatible retained runs for that day and course, captured when a new run starts. Other-course and untagged older scores stay out of the field. An empty field races Nim, the host. Nim never receives a leaderboard entry.
- **The take-home code** carries the sky, rules and sampled pace. The hosted game must accept those rules to race it. It is drawn on the station and needs no connection there; the phone uses its own. Test the code with real phones at the intended distance. Add `&noqr` to the station link if it should be hidden.
- **The warm-up code** opens the board's sky with the best compatible score as a target. It uses a model pace, rather than the winning run's recording, and the screen says so. Phone scores stay on the phone. Open the board as `board.html?noqr` to hide it.
- **The climb** adds up retained scores for the day on the board's sky and rules. Layers sit at 50,000 and at every doubling after it: CLOUD DECK, THUNDERHEADS, STRATOSPHERE, AURORA, LOW ORBIT, MOON, then DEEP SKY 1 and on. The board shows the altitude, the next layer and the flight in the air as a pink segment. A booth station shows one line on its title and the change after saving on its results. Removing a score lowers the climb, a new sky label starts a new one, and the browser's 2,000-score limit can remove older contributions. It gives staff a call for the line, such as "12,000 to the AURORA, who is next?" The pilot named for a layer depends on the clock of the station that saved the flight.

## During the event

- Add `&mute` to a booth link for silence. Fans cannot change sound in booth mode.
- Read the title screen's build, sky, turn count, connection, queue and storage status when checking a station.
- On `board.html?staff`, use **remove** on a row or **REMOVE LATEST** for a recent score outside the top ten. **CLEAR ALL SKIES TODAY** or Shift+R clears every sky and rules group for the date, including scores outside the displayed course. Read the confirmation. Shift+R works on the staff screen only; the public board ignores it. A relay setup asks for the staff key.
- Use **EXPORT ALL SKIES CSV** on the staff screen, or press E on a board, to export all retained scores for the date, including other courses and older records. The sky and rules columns identify tagged scores; legacy rows have blank values. Export periodically and keep the relay's data file.
- Use **EXPORT TURNS** for the local play window's log. A row is written when a turn hands over or returns to the title. The staff counts cover completed turns for today across all skies and rules in that browser profile. The six numbers show turns logged, the median played turn, logged turns started in the last 60 minutes, an estimated hourly pace, handoffs straight to the next run and turns released without a score. A turn still in play or on its results screen is not logged yet.
- Use **EXPORT DAY REPORT** at the end of a session for one text file. Its station section covers those completed local turns across all courses. Its score and climb section covers only the selected day, sky and rules, including records synchronized from other stations. Repeated initials can belong to different people or devices. With several stations, export from each station's own browser for its turn log; do not add their synchronized score totals together, because they can contain the same flights.
- Keep the game visible and its play field stable. Hiding it or changing the play-field size during play cancels that run without saving.

A fan who saves the same initials again sees one more line on the results: the change in points and in flick time since the last retained flight under those initials. Two fans with the same initials will see each other's flights there. With a relay those flights may also come from different stations. The game records neither identity nor the device, so use the station setup and observations when interpreting a comparison.

| What a fan does | What happens | Turn log outcome |
| --- | --- | --- |
| Starts, then never clicks | Returns to the title after eight seconds of play without saving. Taps during the countdown do not count as play | untouched |
| Clicks but pops nothing, then stops | Ends after ten seconds without input and saves nothing | no-hits |
| Stops clicking during a run | Ends after ten seconds without input | saved or unnamed |
| Leaves the initials screen | Saves as `???` after 30 idle seconds and returns to the title | unnamed |
| Leaves the results screen | Returns to the title after 20 idle seconds | saved |
| Presses NEXT PILOT | Starts another turn with empty initials | saved, next turn from results |
| Presses Escape on the results | Returns to the title at once with nothing left on screen | saved |
| Double-clicks SAVE SCORE | Still sees the result | saved |
| Holds Enter while saving | Saves once; repeated key events do not start the next turn | saved |
| Confirms a save with blank or filtered initials | Saves the flight as `???` | saved |
| Hides the game during play | Returns to the title without saving the active run | hidden |
| Resizes the play field during play | Cancels the active run; the next start uses the new dimensions | resized |

The median played turn measures a start action to the station becoming free again for completed turns that produced a saved score, whether confirmed or saved after idle. It includes the countdown, the run, initials and the results screen. The hourly pace estimate divides an hour by that median and assumes no gaps between turns. Actual throughput needs a count over an observed period. `saved` and `unnamed` distinguish a confirmed save from an idle auto-save; they do not count identified and anonymous people.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| Relay not answering or scores waiting | Check the relay laptop and local network. Leave stations open while they retry. |
| Station key needed | Reopen the printed Play stations link. Keep queued scores in that browser until they are accepted. |
| Storage warning | Keep the tab open and use the CSV export on its game results. The browser may be keeping scores only in that window; closing or reloading can lose them. Resolve the browser storage problem before normal booth use. |
| Old scores reappear after a staff change | Check that the board has reconnected to the correct relay and data file. Allow synchronization to finish. |
| Empty board after restart or update | Check the date, sky, rules, browser profile and relay data-file path. Older untagged scores do not join the new course but can still be exported if retained. Clearing browser data removes the local copy. |
| Relay laptop lost power | Restart it with the same data file. Check its loaded-score count and a known result before reopening play. |
| UnsupportedClassVersionError | The launcher found an older Java. Install Java 21 and start again. |
| Two stations show different first clouds | Check the build, sky, rules, play-field size and input mode. Compare the same phase and target number, not two different moments of play. |
| A phone cannot read a code | Check display glare and the phone's distance, then retest both code types. Record the phone and distance that actually work; no booth-distance result is recorded yet. |
| The climb dropped | A score was removed, the day or the sky label changed, or the browser's 2,000-score limit removed older records. Results report the net change after saving, which can be negative at that limit. The climb is the sum of the compatible scores the screen retains. |
| A station and the board show different climbs | With a relay, each adds up what it has synchronized; give it a few seconds. Without a relay, a station and a board in different browser profiles do not share scores at all. |
| A phone reports an incompatible course | Check the game version hosted at the code's public address. Update between sessions; do not treat an older recorded link as a current-course competitor. |

## What is stored

The game asks for initials and records game statistics, the sky and rules version, the run's pace (fifteen score samples), a score ID and a timestamp. It has no account or email form. The climb and the returning-pilot line are read from those same records and store nothing of their own. Browser scores stay in that browser unless a booth relay or an export is used. Give people the option to leave initials blank.

A take-home code holds the sky label, rules version, initials entered, score and sampled pace in a link to the public game. Treat a saved or shared link as a copy of those values. The turn log holds times, outcomes and scores. It holds no initials and stays in the play window's browser until staff export it. The day report is a text file made when staff ask for it. It holds counts, and the initials that reached each layer of the climb.

The browser retains at most 2,000 leaderboard records and up to 4,000 completed turns across dates and courses. Reports and CSV exports describe those retained records. An abrupt browser closure can leave a turn without a final row, and another window cannot export turns that failed to reach shared browser storage. Export during a long event and record any interruptions. The relay log preserves scores and staff changes for recovery; clearing the board does not erase that history. Keep the complete file and choose how long to retain it and exports after the event. Older relay versions cannot interpret this version's removal records, so keep the backup when changing versions.

