# Qodana runs on the booth relay

Tool: Qodana Community for JVM (linter `qodana-jvm-community`, Qodana for JVM 2026.3.1 RC, build QDJVM-263.8789), free Community plan, run natively with the qodana CLI 2026.3.3. Config: [qodana.yaml](../../qodana.yaml).

Command:

```
qodana scan --linter qodana-jvm-community --within-docker=false -i . --print-problems
```

## Run 1 (Dec 14 2026, profile `qodana.recommended`): 3 problems

| Inspection | File | Line | Message |
| --- | --- | --- | --- |
| IgnoreResultOfCall | server/src/dev/skyflick/relay/Relay.java | 145 | Result of 'BlockingQueue.offer()' is ignored |
| InfiniteLoopStatement | server/src/dev/skyflick/relay/Relay.java | 150 | 'while' statement cannot complete without throwing an exception |
| MissingSerialAnnotation | server/src/dev/skyflick/relay/Relay.java | 243 | 'serialVersionUID' can be annotated with '@Serial' annotation |

## Run 2 (same day, after the first fixes): 0 problems

## What the three findings led to

The first fixes were enough to clear the report. Two of them did not yet fix the weakness the inspection was pointing at, so both were finished afterwards, each with a test.

| Finding | First fix (run 2) | What was still wrong | Finished fix | Test in `RelayTest` |
| --- | --- | --- | --- | --- |
| Ignored `offer()` result | A full queue for a stalled leaderboard screen was counted in a field | Nothing ever read the count, so a stalled screen was as invisible as before | `/api/health` reports `dropped` and the number of open `screens` | "events a stalled screen missed are counted in /api/health", "health counts open leaderboard screens" |
| Loop that cannot end | The live-event loop checks its thread's interrupt flag | Nothing interrupted the thread: after `stop()` an open stream stayed alive until its next 15-second ping | `Relay.stop()` shuts the executor down, which interrupts every open stream | "stop() ends open event streams at once" |
| Missing `@Serial` | Added `@Serial` | Nothing | | |

## Settings from here on

`qodana.yaml` now adds the nine inspections that the project's IntelliJ IDEA profile turns on (`.idea/inspectionProfiles/Booth.xml`: resources left open, swallowed errors, unsafe locking, ignored return values) to the recommended set, and fails the run on any problem. `.github/workflows/qodana.yml` runs the same scan on every push when the repository has a `QODANA_TOKEN` secret from qodana.cloud, and lists the findings under the code scanning tab. Without the token the job skips the scan with a notice instead of failing. This repository has no token set, so the runs above are the local ones.

The relay has grown since run 2 (station and staff keys, removing one score, forced writes, a list of files it will serve).

## Run 3 (Dec 14 2026, settings above, build 2026.12.14-3): 1 problem, quality gate failed

| Inspection | File | Line | Message |
| --- | --- | --- | --- |
| IgnoreResultOfCall | server/src/dev/skyflick/relay/ScoreBook.java | 75 | Result of 'FileChannel.write()' is ignored |

The loop around the write already handled partial writes, so no score could be lost, but nothing checked that every byte of the line reached the file. `ScoreBook.write()` now adds up the bytes written and throws if the total does not match, so a short write shows up as a failed save instead of a silent half line.

## Run 4 (same day, after the fix): 0 problems, quality gate passed

Same command and settings, Qodana for JVM 2026.3.1 RC (build QDJVM-263.8789), qodana CLI 2026.3.3. The 45 relay tests still pass.
