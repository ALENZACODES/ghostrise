# GHOSTRISE player trial

**Status: blank protocol. No player results are recorded here.** This sheet is prepared for build 2026.12.14-9 and the `sky-v2` rules. Use it with people on the intended booth hardware. The README keeps earlier scripted results labeled by build; they are not observations of players using this version.

## What to find out

Can a first-time fan begin from the title screen, finish a turn and understand the result without staff explaining it? Can the next person start with no repair or leftover initials? Does anyone choose another turn after seeing their result? Do players and the people waiting notice the race: who is being chased, and whether a pass happened? Does anyone in the line notice the climb, and can a fan say what their own flight did for it?

Decide who to invite and when before collecting observations. Record everyone who starts, including walk-aways and failed turns. Do not report only the successful runs or describe friends testing at home as visitors at a Cloud9 event.

## What the station records for you

From build 2026.12.14-5 the play station keeps a turn log. When a turn finishes its handoff or returns to the title, the log stores the start time, the outcome (saved, unnamed, untouched, no-hits, hidden or resized), seconds to the result screen, seconds until the station was free, the score, whether the next turn started straight from the results screen and whether the initials matched the save before. `saved` means confirmed, including blank or filtered initials; `unnamed` means saved after the initials screen timed out. Export the log from `board.html?staff` with **EXPORT TURNS** after the final handoff and keep the file with this sheet. Record unfinished turns and abrupt browser closures separately, including whether a completed log row was written.

From build 2026.12.14-7, **EXPORT DAY REPORT** writes these counts as one text file. Build 8 labels their scope: the station section includes completed turns for the day across all skies and rules, while scores, repeated-initials comparisons and the climb use the selected course's retained records. Relay scores can come from other stations. The hourly pace is an estimate from the median played turn assuming continuous play with no gaps. Keep the report with this sheet, and record actual turn counts over the observed time alongside that estimate.

The browser retains up to 4,000 turns and 2,000 scores across dates and courses. Use start times and the setup record to separate trial turns from other play that day; the report does not isolate a trial session automatically. Export during longer sessions if older records could leave those lists.

That leaves the observer free to watch people. Match rows by start time. The log cannot see who is a first-time player, what help was given, or whether two turns with the same initials were the same person on the same device, so those stay on paper. The displayed median covers completed played turns that produced a saved score; report abandoned and interrupted outcomes separately as well.

## Setup record

| Field | Record before starting |
| --- | --- |
| Date, place and observer | |
| Build label, sky label, rules version and commit | |
| Device, operating system and browser | |
| Screen size, resolution and refresh rate | |
| Input device and relevant settings | |
| One PC or relay setup | |
| Offline preparation and reload check | |
| Take-home code and warm-up code shown or hidden | |
| Sound setting and room conditions | |
| How participants were invited | |

If the build, course or hardware changes, record the time and start a separate setup record so results are not silently pooled. Use participant IDs in notes. Do not collect names or contact details. Ask before recording a person or quoting them. Allow an anonymous game score and stop the observation if they want to stop.

## Observe one turn

Show the normal title screen and say: "You can try this game if you would like." Let the screen explain it. If someone asks for help, give it and record what you said. Do not withhold help to preserve a result.

| Participant ID | Start time (to match the log) | First-time player? | Start understood without help? | Help given | Initials/reset issue | Chose another turn without a prompt? | Scanned a code? |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | |
| | | | | | | | |
| | | | | | | | |

Turnaround comes from the log: seconds from the start action until the station was free. It includes the countdown, initials entry and the results screen; a 45-second active run is not a 45-second total booth turn. If the log is unavailable, time it by hand and say so.

After their turn, ask: "What were you trying to hit or avoid?", "Who were you racing?", "What did the result tell you?" and "What is the climb?" Record their answer in their own words or label it as an observer summary. Ask any enjoyment or replay question only after recording whether they chose to replay on their own.

## Operational observations

Record an incident when it happens. Keep deliberate walk-away, disconnect and restart exercises separate from ordinary player observations.

| Time | Setup/build | What happened | Player impact | Staff action | Recovery time | Evidence or log |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |
| | | | | | | |

For deliberate setup exercises, confirm that a different sky does not inherit the first course's scores or live row, while CSV still contains retained records from both. The station turn log should continue to include completed turns from both skies, as its label says. Confirm that the initial fullscreen transition completes during the countdown, and a later play-field resize cancels the active run. Hold Enter while saving and check that the results stay until a fresh action or idle timeout. Check that staff understand CLEAR ALL SKIES TODAY affects every course for the date. Record outcomes of these exercises separately from ordinary turns.

Watch the second screen from where someone would wait. Note whether they can tell who is playing, where the score ranks, who is being chased and when a run has finished. Note whether anyone reads the climb card: the altitude, the next layer and the pink segment for the flight in the air. Write down what people say when a layer is reached, or that nobody reacted. If a fan saves the same initials twice, note whether they read the line that compares the two flights and whether it was really the same person. Record scan success for both code types, the phone and distance. Check whether the phone accepts the recorded link's course rules. Ask whether the warm-up screen makes clear that its ghost is a model-pace score target. Check that different people start with empty initials. For a relay, note pending-score messages and confirm saved results on the remote board.

## Report only what was observed

| Measure | Result, with numerator and denominator where relevant |
| --- | --- |
| People invited, people who started and people who completed | |
| First-time players who started without help | |
| Turns needing staff help | |
| Turn log: turns by outcome, median and range of seconds until the station was free | |
| People who voluntarily chose another turn (observed), and turns the log flags with repeated initials | |
| Day report: estimated turns an hour at the median with no gaps; actual turns counted over the observation period; busiest hour by start time | |
| Day report: initials with more than one retained flight, and how many beat their first retained flight. State how many you observed to be the same person on matching hardware | |
| Players who could say who they were racing | |
| Players and people waiting who could say what the climb is, and layers reached during the session | |
| Codes scanned: attempts and successes by type, phone and distance | |
| Compatible recorded links accepted; incompatible links explained | |
| Handoff failures, missing scores or misleading status messages | |
| Total observed time on the stated setup | |
| Changes made after this trial | |

Keep missing observations marked as missing. Describe the sample, setting and hardware next to any number used in the submission. A small trial can show usability on that setup; it does not establish esports skill improvement or performance across a full event. Describe a better second score as the observed change between those runs, with whether the person and hardware matched. Preserve the empty fields until the trial actually happens.

