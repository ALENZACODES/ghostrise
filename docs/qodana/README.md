# Qodana runs on the booth relay

Recorded history of Qodana Community for JVM on the Java booth relay, from the first scan through run 7 on build 2026.12.14-6. Each result below applies to the stated version of the Java sources. These JVM inspections did not analyse the JavaScript game.

Build 2026.12.14-6 changed the relay score format to retain course tags and recorded pace, and run 7 scanned that change. Build 2026.12.14-7 added the climb, the day report and a reworked leaderboard column in JavaScript, HTML and CSS. Build 2026.12.14-8 fixes handoffs and reporting in those browser files. Neither build changes Java source, so run 7 remains the latest scan of the relay. No new Qodana run is claimed for build 8, and no result on this page describes the JavaScript changes.

Tool: Qodana Community for JVM (linter `qodana-jvm-community`, Qodana for JVM 2026.3.1 RC, build QDJVM-263.8789), free Community plan, run natively with the qodana CLI 2026.3.3. Config: [qodana.yaml](../../qodana.yaml).

Command:

```
qodana scan --linter qodana-jvm-community --within-docker=false -i . --print-problems
```

## Run 1 (Dec 14 2026, profile `qodana.recommended`): 3 problems

| Inspection | File | Line | Message |
| --- | --- | --- | --- |
| IgnoreResultOfCall | server/src/dev/ghostrise/relay/Relay.java | 145 | Result of 'BlockingQueue.offer()' is ignored |
| InfiniteLoopStatement | server/src/dev/ghostrise/relay/Relay.java | 150 | 'while' statement cannot complete without throwing an exception |
| MissingSerialAnnotation | server/src/dev/ghostrise/relay/Relay.java | 243 | 'serialVersionUID' can be annotated with '@Serial' annotation |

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
| IgnoreResultOfCall | server/src/dev/ghostrise/relay/ScoreBook.java | 75 | Result of 'FileChannel.write()' is ignored |

The loop already continued while the buffer had bytes remaining, so ordinary partial writes were retried. The baseline fix also added up the returned byte counts and compared the total with the original length. That addressed the inspection finding, but the counter was not an independent durability check: a completed buffer already accounts for those bytes. It did not establish recovery from a failed append, a write that makes no progress, or a failed staff-removal save.

## Run 4 (same day, after the fix): 0 problems, quality gate passed

Recorded with the same command and settings, Qodana for JVM 2026.3.1 RC (build QDJVM-263.8789), qodana CLI 2026.3.3. The baseline record also reports 45 passing relay checks.

## Run 5 (Dec 14 2026, build 2026.12.14-4): 0 problems, quality gate passed

Build 2026.12.14-4 rewrote the persistence and synchronization paths (an event log with removal and clear-day records, a separate journal, and a test class for it), so the run 4 result no longer covered the relay. Run 5 scanned the new code with the same strict settings: the recommended profile plus the nine inspections from the project's Booth profile, and a fail threshold of zero. It reported 0 problems. Same tools: Qodana for JVM 2026.3.1 RC (build QDJVM-263.8789), qodana CLI 2026.3.3, run locally with `--within-docker=false`.

The GitHub workflow still skips the scan with a notice because the repository has no Qodana Cloud token, so every result on this page is from a local run.

## Run 6 (Dec 14 2026, build 2026.12.14-5): 0 problems, quality gate passed

Same command, strict settings and tool versions as run 5. Run 6 rechecked the Java relay in the build 2026.12.14-5 tree. That build added the ghost race, take-home codes and turn log in JavaScript; its Java relay was unchanged from build 4. The scan reported 0 findings in the Java code, not in those new JavaScript features.

## Run 7 (Dec 14 2026, build 2026.12.14-6): 0 problems, quality gate passed

Same command, strict settings and tool versions as runs 5 and 6. Build 2026.12.14-6 changed the relay's score format (course and rules tags and recorded pace travel with each score), so this run covers changed Java code. It reported 0 problems. The 92 relay checks, including the HTTP and live-event tests, pass on the same tree.
