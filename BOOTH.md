# SKYFLICK at your booth

A fan starts a 45-second run, enters initials and sees their score, their place and a short flight report. Each race uses today's retained runs on the same sky and course rules. Every saved score also lifts the climb, one altitude for the whole booth. NEXT PILOT starts with empty initials; leaving the results alone returns the game to its title. A second window follows the local run and shows the chase and the climb to the line.

This guide describes build **2026.12.14-7**, course rules `sky-v2`. The README lists which checks ran on which build. Finish the checks it still lists as open, and the hardware checks below, before opening the station.

## Pick a setup

| | One PC, two monitors | Several stations, one big screen |
| --- | --- | --- |
| Equipment | PC with Chrome or Edge and a second monitor | Laptop with Java 21, play stations and a browser on the big screen |
| Connection | None after offline preparation and a successful reload check | A local booth network and the relay laptop; internet is not required |
| Scores | Browser storage on the PC | Local queues on stations and a score log on the relay laptop |
| Live display | Current local run, its chase and finished scores | Finished scores from every connected station |
| The climb | Every saved score in this browser for the day, sky and rules | Every finished score the board has synchronized from the stations |
| Ghosts | Today's compatible retained runs, with recorded pace when valid | Compatible finished runs from connected stations, including valid recorded pace |

Use one play window per browser profile. For a competition, keep the same sky and rules on every station and use matching screens, window sizes and input devices. The course repeats planned starting positions. It does not make phones, mouse stations or different frame rates equivalent. Changing the play field during active play cancels that run.

## One PC, two monitors

1. While online, open `https://alenza.dev/skyflick/?booth` in a normal browser profile.
2. Open `https://alenza.dev/skyflick/board.html` in a second window of that same profile and move it to the other monitor. Use F11 for the board.
3. Wait for offline preparation. Check the build on the game title, confirm matching course labels on both windows and check for storage warnings.
4. Disconnect the internet and reload both windows. Play a turn, save it and confirm that it appears on the board. Restore the connection only if needed to finish preparation.

Keep both windows open during the event. Avoid private or guest profiles, and do not clear browser data. The first click or tap requests fullscreen for the game when the browser permits it.

For a newer build, update between sessions while online: close every game and board window, reopen them, check the build and repeat step 4. An active session keeps its current cached build.

No internet even during preparation? Use the booth kit on this PC and open the localhost links printed by its launcher.

## Several stations

1. Prepare the `skyflick-booth.zip` kit using the README instructions. Back up any existing relay score file before using this version. On the relay laptop, install Java 21, unzip the kit and open `start-booth.bat` on Windows, `start-booth.command` on macOS or `start-booth.sh` on Linux.
2. Open the printed **Play stations** link on each station, **Big screen** on the TV and **Staff screen** on the staff device. Check that every component is the current build and uses the same sky and rules. An older relay can discard fields the new course needs.
3. Test a saved score from each station. Keep the laptop awake and leave its launcher window open.

Use the booth's own network. The launchers have two optional settings: `SKYFLICK_STATION_KEY` restricts who can post scores, and `SKYFLICK_STAFF_KEY` enables staff removals and resets. Set both before opening the links. Keep the station link with its key for staff setup.

Stations can play through a relay outage once loaded. They retry queued scores when the relay returns. A remote station cannot load or reload the game while the relay laptop is unreachable. Synchronize the booth machines' clocks before play; day boundaries, the day's sky and clear-day cutoffs use those clocks.

The big screen receives saved results from remote stations. Its moving NOW FLYING row and the chase are for a game in the same browser profile as that board.

## The sky, the ghosts and the codes

- **The sky** defaults to the date. For a separate round, add `sky=FINALS` to each station and board URL, using `?` for the first parameter and `&` after existing parameters. The board groups today's scores by that sky and the `sky-v2` rules. A new label does not prove nobody has practised it, so choose the competition format deliberately.
- **Ghosts** are compatible retained runs for that day and course, captured when a new run starts. Other-course and untagged older scores stay out of the field. An empty field races Nim, the host. Nim never receives a leaderboard entry.
- **The take-home code** carries the sky, rules and sampled pace. The hosted game must accept those rules to race it. It is drawn on the station and needs no connection there; the phone uses its own. Test the code with real phones at the intended distance. Add `&noqr` to the station link if it should be hidden.
- **The warm-up code** opens the board's sky with the best compatible score as a target. It uses a model pace, rather than the winning run's recording, and the screen says so. Phone scores stay on the phone. Open the board as `board.html?noqr` to hide it.
- **The climb** adds up every saved score of the day on the board's sky and rules. Layers sit at 50,000 and at every doubling after it: CLOUD DECK, THUNDERHEADS, STRATOSPHERE, AURORA, LOW ORBIT, MOON, then DEEP SKY 1 and on. The board shows the altitude, the next layer and the flight in the air as a pink segment. A booth station shows one line on its title and one on its results. Nothing is stored for it: removing a score lowers the climb, and a new sky label starts a new one. It is a call for the line ("12,000 to the AURORA, who is next?"), not a prize ranking. The pilot named for a layer depends on the clock of the station that saved the flight.

## During the event

- Add `&mute` to a booth link for silence. Fans cannot change sound in booth mode.
- Read the title screen's build, sky, turn count, connection, queue and storage status when checking a station.
- On `board.html?staff`, use **remove** on a row or **Remove latest** for a recent score outside the top ten. **CLEAR ALL SKIES TODAY** or Shift+R clears every sky and rules group for the date, including scores outside the displayed course. Read the confirmation. A relay setup asks for the staff key.
- Use **Export CSV** on the staff screen, or press E on a board, to export all retained scores for the date, including other courses and older records. The sky and rules columns identify tagged scores; legacy rows have blank values. Export periodically and keep the relay's data file.
- Use **Export turns** on the staff screen for the turn log of the play window in that browser profile: one row for each turn with its outcome and times. The staff screen also shows turns today, the median turn, turns in the last 60 minutes, turns an hour at that median, starts straight from a results screen and turns released without a score.
- Use **Export day report** at the end of a session for one text file with the same counts, the busiest hour, the scores on the board's sky, how initials that flew more than once compared with their first flight, and the climb. It names the initials that reached each layer, which are the ones already shown on the board. It covers one play window and one board. With several stations, export it on each station's own browser for that station's turns.
- Keep the game visible and its play field stable. Hiding it or changing the play-field size during play cancels that run without saving.

A fan who saves the same initials again sees one more line on the results: the change in points and in flick time since the last flight under those initials. Two fans with the same initials will see each other's flights there. The game has no other way to know a pilot.

| What a fan does | What happens | Turn log outcome |
| --- | --- | --- |
| Starts, then never clicks | Returns to the title after eight seconds of play without saving | untouched |
| Clicks but pops nothing, then stops | Ends after ten seconds without input and saves nothing | no-hits |
| Stops clicking during a run | Ends after ten seconds without input | saved or unnamed |
| Leaves the initials screen | Saves as `???` after 30 idle seconds and returns to the title | unnamed |
| Leaves the results screen | Returns to the title after 20 idle seconds | saved |
| Presses NEXT PILOT | Starts another turn with empty initials | saved, next turn from results |
| Double-clicks SAVE SCORE | Still sees the result | saved |
| Hides the game during play | Returns to the title without saving the active run | hidden |
| Resizes the play field during play | Cancels the active run; the next start uses the new dimensions | resized |

The median turn is the time from a start action until the station was free again, for turns that were played. It includes the countdown, the run, initials and the results screen. A 45-second run is not a 45-second turn.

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
| The climb dropped | A score was removed, the day or the sky label changed, or this browser passed 2,000 stored scores and let old ones go. The climb is always the sum of the scores the screen holds. |
| A station and the board show different climbs | With a relay, each adds up what it has synchronized; give it a few seconds. Without a relay, a station and a board in different browser profiles do not share scores at all. |
| A phone reports an incompatible course | Check the game version hosted at the code's public address. Update between sessions; do not treat an older recorded link as a current-course competitor. |

## What is stored

The game asks for initials and records game statistics, the sky and rules version, the run's pace (fifteen score samples), a score ID and a timestamp. It has no account or email form. The climb and the returning-pilot line are read from those same records and store nothing of their own. Browser scores stay in that browser unless a booth relay or an export is used. Give people the option to leave initials blank.

A take-home code holds the sky label, rules version, initials entered, score and sampled pace in a link to the public game. Treat a saved or shared link as a copy of those values. The turn log holds times, outcomes and scores. It holds no initials and stays in the play window's browser until staff export it. The day report is a text file made when staff ask for it. It holds counts, and the initials that reached each layer of the climb.

The browser retains at most 2,000 leaderboard records and up to 4,000 turns. CSV exports cover retained records. The relay log preserves scores and staff changes for recovery; clearing the board does not erase that history. Keep the complete file and choose how long to retain it and exports after the event. Older relay versions cannot interpret this version's removal records, so keep the backup when changing versions.

