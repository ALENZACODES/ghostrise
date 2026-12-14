# SKYFLICK at your booth

One page for the person who sets the booth up. No programming needed.

A fan taps the screen, plays for 45 seconds, enters three initials and sees their rank. The game then resets itself for the next fan. A second screen shows today's top 10 and follows the run in progress.

## Pick a setup

| | Setup A: one PC, two screens | Setup B: several stations, one big screen |
| --- | --- | --- |
| You need | One PC with Chrome or Edge and a second monitor or TV | One laptop with Java 21 on the booth network, plus the play stations and a TV with a browser |
| Network | None once the game has loaded | Local network only. No internet |
| Scores are kept | In the browser on that PC | In one file on the laptop |

## Setup A: one PC, two screens

1. While the PC is online, open `https://alenza.dev/skyflick/?booth` once. From then on it starts with no internet.
2. Leave that window on the play screen. The first tap makes it full screen.
3. Open `https://alenza.dev/skyflick/board.html` in a second window of the same browser, drag it to the TV and press F11.

Use a normal browser window, not a private or guest one, and do not clear the browser's data during the event: the scores live there.

No internet at the venue at all, not even once? Use the booth kit on the same PC (Setup B, step 1) and open `http://localhost:8090/?booth` and `http://localhost:8090/board.html`.

## Setup B: several stations, one big screen

1. On the laptop: install Java 21 (free, https://adoptium.net), unzip `skyflick-booth.zip` and double-click `start-booth` (`.bat` on Windows, `.command` on macOS, `.sh` on Linux). A window opens and lists the links to use.
2. On each play station, open the **Play stations** link.
3. On the TV, open the **Big screen** link and press F11.
4. On your own phone or laptop, open the **Staff screen** link.

Keep the laptop on and its window open all day. A station that is already running keeps working if the laptop drops off the network: it saves scores locally and sends them when the laptop is back. A station that is restarted while the laptop is off cannot load the game.

Two optional keys, set by editing two lines in the start file:

- `SKYFLICK_STATION_KEY`: only stations opened with the link the relay prints can put scores on the board. Use it on any network that fans can also join.
- `SKYFLICK_STAFF_KEY`: lets the staff screen remove a score or clear the day on every screen at once.

## Kiosk tips

- Start a station locked to the game: `chrome --kiosk --app="http://LAPTOP:8090/?booth"` (Edge: `msedge --kiosk "http://LAPTOP:8090/?booth" --edge-kiosk-type=fullscreen`).
- Loud hall, or a booth that must stay quiet: add `&mute` to the station link. Fans cannot change the sound in booth mode.
- The small line at the bottom left of the title screen shows the build and, with a relay, whether the station is connected and how many scores are waiting to upload.

## What fans do, and what the game does about it

| A fan | The game |
| --- | --- |
| Taps the screen and walks away | Returns to the title after 8 seconds. Nothing is saved |
| Stops playing mid-run | Ends the run after 10 seconds without a tap |
| Plays, then leaves without initials | Saves the score as `???` after 30 seconds and resets |
| Stays on the results screen | Returns to the title after 20 seconds |
| Double-taps SAVE SCORE | Still sees their result |
| Types a rude three-letter word | It goes on the board as `???` |

The next fan always starts with empty initials.

## During the day

- **A name the filter missed:** open the staff screen (`board.html?staff`) and press **remove** on that row.
- **Clear today's board:** on the staff screen, press Shift+R.
- **Save today's scores:** on any leaderboard screen, press E. A CSV file downloads.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| The title screen says `relay not answering` | Check that the laptop is on, awake and on the same network. Stations reconnect by themselves within 10 seconds |
| The title screen says `STATION KEY NEEDED` | Open the station with the **Play stations** link from the relay window again. No scores are lost |
| The big screen is empty after a restart (Setup A) | The browser's data was cleared or a private window was used. Scores from before cannot be brought back |
| The power went out (Setup B) | Start the relay again. Every score it had confirmed is still in `skyflick-scores.jsonl` |
| A station is frozen or shows an error page | Reload it (F5). Its saved scores are not affected |
| The relay window shows `UnsupportedClassVersionError` | The laptop has an older Java. Install Java 21 and start again |

## Privacy

No accounts, no sign-up and no personal data: three initials and a score. Nothing leaves the booth machines.
