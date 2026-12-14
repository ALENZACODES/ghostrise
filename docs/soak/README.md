# Soak test results

Each file here is the output of one `tools/soak.py` run: a bot plays run after run in one page with no reload, and the numbers are written out as they were measured. The newest file is the 10-minute run on build 2026.12.14-8 at 1920x1080.

| File | What ran |
| --- | --- |
| [2026-12-14-headless-30min.json](2026-12-14-headless-30min.json) | Build 2026.12.14-2, 30 minutes, booth mode, leaderboard pre-filled to 2,000 scores, headless Chrome 158 at 1280x720 on a 2-core cloud machine with no GPU (every frame drawn in software) |
| [2026-12-14-headless-10min-build5.json](2026-12-14-headless-10min-build5.json) | Build 2026.12.14-5, 10 minutes, booth mode, today's board pre-filled to 2,000 scores so every race has 2,000 ghosts, headless Chrome 157 at 1280x720 on an 8-core cloud machine with no GPU. For part of the run the same machine was also rendering the README media. |
| [2026-12-14-headless-10min-build6.json](2026-12-14-headless-10min-build6.json) | Build 2026.12.14-6 (rules sky-v2), 10 minutes, booth mode, this sky's board pre-filled to 2,000 scores so every race has 2,000 ghosts, headless Chrome 157 at 1280x720 on the same cloud machine, run on its own. |
| [2026-12-14-headless-10min-build7-1080p.json](2026-12-14-headless-10min-build7-1080p.json) | Build 2026.12.14-7 (rules sky-v2), 10 minutes, booth mode, 1920x1080 window, this sky's board pre-filled to 2,000 scores so every race has 2,000 ghosts, headless Chrome 157 on the same cloud machine with no GPU, run on its own. 50.7 average frames per second with the full HD canvas drawn in software. The earlier runs used different builds and smaller windows. |
| [2026-12-14-headless-10min-build8-1080p.json](2026-12-14-headless-10min-build8-1080p.json) | Build 2026.12.14-8 (rules sky-v2), same conditions as the build 7 run: 10 minutes, booth mode, 1920x1080, 2,000 ghosts per race, headless Chrome 157, no GPU, run on its own. 49.8 average frames per second. |

## Reading a result

- `flights`: runs started. `saved`: runs that ended with initials saved.
- `walkaways`: the bot tapped the title and did nothing. Correct outcome: back to the title, nothing saved.
- `abandoned`: the bot played and left the initials screen untouched. Correct outcome: saved as ??? after 30 seconds, then back to the title.
- `doubleClicks`: the bot clicked SAVE SCORE twice, 0.15 seconds apart. Correct outcome: the results screen stays.
- `idleResets`: the bot left the results screen alone. Correct outcome: back to the title after 20 seconds with nothing of the last player left behind.
- `faults`: any of the above ending differently, with a line in `faultLog` for each. `errors`: script errors.
- `frameMs`: how long frames took, as percentiles. `longFrames`: frames slower than 33 ms.
- `heapAfterGcMB`: JavaScript heap measured before each flight, after a forced collection.
- `boardSize`: scores on the soak leaderboard at the end. Soak scores are kept apart from real players' scores.
- `turnLog` (from build 2026.12.14-5): the station's own turn log for the run, with turns by outcome and the median time from a start action to a free station. These are the bot's times. They show the log works; they are not turn times for people.

## What is still missing

The 30-minute run on build 2026.12.14-2 predates the ghost race. The 10-minute runs on builds 2026.12.14-5 and 2026.12.14-6 exercise a full field of 2,000 ghosts, and the build 6 run covers the `sky-v2` course. The build 7 run includes the climb in the game at 1920x1080. The dedicated board's layout was checked in the separate browser suite; this soak drives one game page. The build 8 run repeats the build 7 conditions after the handoff and reporting fixes. None of these runs establishes a full day at a booth or frame rates on the intended gaming PC.

Build 7 adds a different kind of check to the Node suite: a booth day on a stepped clock. The same bot plays in Node with drawing and sound replaced by doubles, so hours of booth time pass in seconds, and the test fails on any fault, leftover initials, missing score or unlogged turn. It covers what a long soak cannot reach quickly, the state carried from one fan to the next over hundreds of turns. It does not draw a frame, so frame rate and memory still need the browser runs on this page. The build 8 Node suite passed with eight simulated hours, 587 flights, 519 saved scores and zero faults; [its output](../checks/2026-12-14-node-build8-202-tests.txt) is kept separately from these browser soak files.

Run the current build before recording new evidence, and keep its build, duration, hardware and complete output with the result. Longer unattended and visible hardware runs are still planned. These are instructions for later work, not completed checks:

```
python3 tools/soak.py http://127.0.0.1:8000 --minutes 480 --out docs/soak/<date>-headless-8h.json
python3 tools/soak.py http://127.0.0.1:8000 --minutes 60 --headed --note "<the booth PC and its display>" --out docs/soak/<date>-booth-pc.json
```

