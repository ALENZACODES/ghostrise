# Soak test results

Each file here is the output of one `tools/soak.py` run: a bot plays run after run in one page with no reload, and the numbers are written out as they were measured.

| File | What ran |
| --- | --- |
| [2026-12-14-headless-30min.json](2026-12-14-headless-30min.json) | Build 2026.12.14-2, 30 minutes, booth mode, leaderboard pre-filled to 2,000 scores, headless Chrome 158 at 1280x720 on a 2-core cloud machine with no GPU (every frame drawn in software) |
| [2026-12-14-headless-10min-build5.json](2026-12-14-headless-10min-build5.json) | Build 2026.12.14-5, 10 minutes, booth mode, today's board pre-filled to 2,000 scores so every race has 2,000 ghosts, headless Chrome 157 at 1280x720 on an 8-core cloud machine with no GPU. For part of the run the same machine was also rendering the README media. |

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

Thirty minutes in a headless browser shows the booth loop holds together on a full leaderboard. It does not show a day at a booth, and software drawing says little about frame rates on a gaming PC. The recorded run is also older than the ghost race: from build 2026.12.14-5 a run on a full board races 2,000 ghosts, and that has not been soaked yet. Two more runs belong in this folder:

```
python3 tools/soak.py http://127.0.0.1:8000 --minutes 480 --out docs/soak/<date>-headless-8h.json
python3 tools/soak.py http://127.0.0.1:8000 --minutes 60 --headed --note "<the booth PC and its display>" --out docs/soak/<date>-booth-pc.json
```
