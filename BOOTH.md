# SKYFLICK at your booth

A fan starts a 45-second run, enters initials and sees their score. NEXT PILOT starts with empty initials; leaving the results alone returns the game to its title. A second window can follow the local run.

## Pick a setup

| | One PC, two monitors | Several stations, one big screen |
| --- | --- | --- |
| Equipment | PC with Chrome or Edge and a second monitor | Laptop with Java 21, play stations and a browser on the big screen |
| Connection | None after offline preparation and a successful reload check | A local booth network and the relay laptop; internet is not required |
| Scores | Browser storage on the PC | Local queues on stations and a score log on the relay laptop |
| Live display | Current local run and finished scores | Finished scores from every connected station |

Use one play window per browser profile. Use matching screens and input devices for a score competition. A phone and a mouse station give different playing conditions.

## One PC, two monitors

1. While online, open `https://alenza.dev/skyflick/?booth` in a normal browser profile.
2. Open `https://alenza.dev/skyflick/board.html` in a second window of that same profile and move it to the other monitor. Use F11 for the board.
3. Wait for offline preparation. Check the build on the booth title screen and check for storage warnings.
4. Disconnect the internet and reload both windows. Play a turn, save it and confirm that it appears on the board. Restore the connection only if needed to finish preparation.

Keep both windows open during the event. Avoid private or guest profiles, and do not clear browser data. The first click or tap requests fullscreen for the game when the browser permits it.

For a newer build, update between sessions while online: close every game and board window, reopen them, check the build and repeat step 4. An active session keeps its current cached build.

No internet even during preparation? Use the booth kit on this PC and open the localhost links printed by its launcher.

## Several stations

1. Prepare the `skyflick-booth.zip` kit using the README instructions. Back up any existing relay score file before using this version. On the relay laptop, install Java 21, unzip the kit and open `start-booth.bat` on Windows, `start-booth.command` on macOS or `start-booth.sh` on Linux.
2. Open the printed **Play stations** link on each station, **Big screen** on the TV and **Staff screen** on the staff device.
3. Test a saved score from each station. Keep the laptop awake and leave its launcher window open.

Use the booth's own network. The launchers have two optional settings: `SKYFLICK_STATION_KEY` restricts who can post scores, and `SKYFLICK_STAFF_KEY` enables staff removals and resets. Set both before opening the links. Keep the station link with its key for staff setup.

Stations can play through a relay outage once loaded. They retry queued scores when the relay returns. A remote station cannot load or reload the game while the relay laptop is unreachable. Synchronize the booth machines' clocks before play; day boundaries and clear-day cutoffs use those clocks.

The big screen receives saved results from remote stations. Its moving NOW FLYING row is for a game in the same browser profile as that board.

## During the event

- Add `&mute` to a booth link for silence. Fans cannot change sound in booth mode.
- Read the title screen's build, connection, queue and storage status when checking a station.
- On `board.html?staff`, use **remove** on a row or **Remove latest** for a recent score outside the top ten. **Clear today** or Shift+R clears today. A relay setup asks for the staff key.
- Use **Export CSV** on the staff screen, or press E on a board, to export the scores currently held there. Export periodically and keep the relay's data file.
- Keep the game visible. Switching away or minimizing it cancels an unfinished run without saving.

| What a fan does | What happens |
| --- | --- |
| Starts, then never clicks | Returns to the title after eight seconds of play without saving |
| Stops clicking during a run | Ends after ten seconds without input |
| Leaves the initials screen | Saves as `???` after 30 idle seconds and returns to the title |
| Leaves the results screen | Returns to the title after 20 idle seconds |
| Presses NEXT PILOT | Starts another turn with empty initials |
| Double-clicks SAVE SCORE | Still sees the result |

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

## What is stored

The game asks for initials and records game statistics, a score ID and a timestamp. It has no account or email form. Browser scores stay in that browser unless a booth relay or an export is used. Give people the option to leave initials blank.

The browser retains at most 2,000 leaderboard records, including today's best ten. CSV exports cover retained records. The relay log preserves scores and staff changes for recovery; clearing the board does not erase that history. Keep the complete file and choose how long to retain it and exports after the event. Older relay versions cannot interpret this version's removal records, so keep the backup when changing versions.
