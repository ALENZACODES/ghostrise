# SKYFLICK at your booth

A fan starts a 45-second run, enters initials and sees their score, their place and a short flight report. Every fan flies the same sky that day and races the runs saved before theirs. NEXT PILOT starts with empty initials; leaving the results alone returns the game to its title. A second window follows the local run and shows the chase to the line.

## Pick a setup

| | One PC, two monitors | Several stations, one big screen |
| --- | --- | --- |
| Equipment | PC with Chrome or Edge and a second monitor | Laptop with Java 21, play stations and a browser on the big screen |
| Connection | None after offline preparation and a successful reload check | A local booth network and the relay laptop; internet is not required |
| Scores | Browser storage on the PC | Local queues on stations and a score log on the relay laptop |
| Live display | Current local run, its chase and finished scores | Finished scores from every connected station |
| Ghosts | Every run saved today, with its recorded pace | Runs from this station with their recorded pace; runs from other stations with a steady model pace |

Use one play window per browser profile. Use matching screens and input devices for a score competition. A phone and a mouse station give different playing conditions, and the shared sky only lines up exactly on windows of the same size.

## One PC, two monitors

1. While online, open `https://alenza.dev/skyflick/?booth` in a normal browser profile.
2. Open `https://alenza.dev/skyflick/board.html` in a second window of that same profile and move it to the other monitor. Use F11 for the board.
3. Wait for offline preparation. Check the build and the sky on the booth title screen and check for storage warnings.
4. Disconnect the internet and reload both windows. Play a turn, save it and confirm that it appears on the board. Restore the connection only if needed to finish preparation.

Keep both windows open during the event. Avoid private or guest profiles, and do not clear browser data. The first click or tap requests fullscreen for the game when the browser permits it.

For a newer build, update between sessions while online: close every game and board window, reopen them, check the build and repeat step 4. An active session keeps its current cached build.

No internet even during preparation? Use the booth kit on this PC and open the localhost links printed by its launcher.

## Several stations

1. Prepare the `skyflick-booth.zip` kit using the README instructions. Back up any existing relay score file before using this version. On the relay laptop, install Java 21, unzip the kit and open `start-booth.bat` on Windows, `start-booth.command` on macOS or `start-booth.sh` on Linux.
2. Open the printed **Play stations** link on each station, **Big screen** on the TV and **Staff screen** on the staff device.
3. Test a saved score from each station. Keep the laptop awake and leave its launcher window open.

Use the booth's own network. The launchers have two optional settings: `SKYFLICK_STATION_KEY` restricts who can post scores, and `SKYFLICK_STAFF_KEY` enables staff removals and resets. Set both before opening the links. Keep the station link with its key for staff setup.

Stations can play through a relay outage once loaded. They retry queued scores when the relay returns. A remote station cannot load or reload the game while the relay laptop is unreachable. Synchronize the booth machines' clocks before play; day boundaries, the day's sky and clear-day cutoffs use those clocks.

The big screen receives saved results from remote stations. Its moving NOW FLYING row and the chase are for a game in the same browser profile as that board.

## The sky, the ghosts and the codes

- **The sky** is the same for every pilot on the same date. The booth title shows its label next to the build. For a final on a sky nobody has seen, add `&sky=FINALS` (any short name) to every station link and to the board link.
- **Ghosts** are the runs saved today on that station's board. Clearing today on the staff screen also clears the field, and the next pilot races Nim, the host, until a score is saved.
- **The take-home code** on the booth results screen opens the hosted game on the same sky with that run as the ghost. It is drawn on the station and needs no connection there; the phone uses its own. Some fans will take a few seconds to scan it. Add `&noqr` to the station link if the line has to move faster.
- **The warm-up code** on the big screen lets people in the line fly today's sky on their phones against the best score so far. Phone scores stay on the phone. Open the board as `board.html?noqr` to hide it.

## During the event

- Add `&mute` to a booth link for silence. Fans cannot change sound in booth mode.
- Read the title screen's build, sky, turn count, connection, queue and storage status when checking a station.
- On `board.html?staff`, use **remove** on a row or **Remove latest** for a recent score outside the top ten. **Clear today** or Shift+R clears today. A relay setup asks for the staff key.
- Use **Export CSV** on the staff screen, or press E on a board, to export the scores currently held there. Export periodically and keep the relay's data file.
- Use **Export turns** on the staff screen for the turn log of the play window in that browser profile: one row for each turn with its outcome and times. The staff screen also shows turns today, the median turn and turns in the last 60 minutes.
- Keep the game visible. Switching away or minimizing it cancels an unfinished run without saving.

| What a fan does | What happens | Turn log outcome |
| --- | --- | --- |
| Starts, then never clicks | Returns to the title after eight seconds of play without saving | untouched |
| Clicks but pops nothing, then stops | Ends after ten seconds without input and saves nothing | no-hits |
| Stops clicking during a run | Ends after ten seconds without input | saved or unnamed |
| Leaves the initials screen | Saves as `???` after 30 idle seconds and returns to the title | unnamed |
| Leaves the results screen | Returns to the title after 20 idle seconds | saved |
| Presses NEXT PILOT | Starts another turn with empty initials | saved, next turn from results |
| Double-clicks SAVE SCORE | Still sees the result | saved |

The median turn is the time from a start action until the station was free again, for turns that were played. It includes the countdown, the run, initials and the results screen. A 45-second run is not a 45-second turn.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| Relay not answering or scores waiting | Check the relay laptop and local network. Leave stations open while they retry. |
| Station key needed | Reopen the printed Play stations link. Keep queued scores in that browser until they are accepted. |
| Storage warning | Keep the tab open and use the CSV export on its game results. The browser may be keeping scores only in that window; closing or reloading can lose them. Resolve the browser storage problem before normal booth use. |
| Old scores reappear after a staff change | Check that the board has reconnected to the correct relay and data file. Allow synchronization to finish. |
| Empty board after restart | Check the browser profile or relay data-file path. Clearing browser data removes the local copy. |
| Relay laptop lost power | Restart it with the same data file. Check its loaded-score count and a known result before reopening play. |
| UnsupportedClassVersionError | The launcher found an older Java. Install Java 21 and start again. |
| Two stations show different first clouds | Check that both have the same date, the same `&sky=` name if one is used, and the same window size. |
| A phone cannot read a code | Move closer or zoom in. The big-screen code is coarser than the one on the results screen so it reads from further away. |

## What is stored

The game asks for initials and records game statistics, the run's pace (fifteen score samples), a score ID and a timestamp. It has no account or email form. Browser scores stay in that browser unless a booth relay or an export is used. Give people the option to leave initials blank.

A take-home code holds the sky label, the initials entered, the score and the pace. Nothing else is in it, and it exists only on the screen and in whatever scans it. The turn log holds times, outcomes and scores. It holds no initials and stays in the play window's browser until staff export it.

The browser retains at most 2,000 leaderboard records, including today's best ten, and up to 4,000 turns. CSV exports cover retained records. The relay log preserves scores and staff changes for recovery; clearing the board does not erase that history. Keep the complete file and choose how long to retain it and exports after the event. Older relay versions cannot interpret this version's removal records, so keep the backup when changing versions.
