# Qodana runs on the booth relay

Tool: Qodana Community for JVM (linter `qodana-jvm-community`, Qodana for JVM 2026.3.1 RC, build QDJVM-263.8789), free Community plan, run natively with the qodana CLI 2026.3.3. Profile: `qodana.recommended`. Config: [qodana.yaml](../../qodana.yaml).

Command:

```
qodana scan --linter qodana-jvm-community --within-docker=false -i . --print-problems
```

## Run 1 (Dec 14 2026): 3 problems

| Inspection | File | Line | Message | Fix |
| --- | --- | --- | --- | --- |
| IgnoreResultOfCall | server/src/dev/skyflick/relay/Relay.java | 145 | Result of 'BlockingQueue.offer()' is ignored | A full queue for a stalled leaderboard screen is now counted instead of silently ignored. |
| InfiniteLoopStatement | server/src/dev/skyflick/relay/Relay.java | 150 | 'while' statement cannot complete without throwing an exception | The live-event loop now ends when its thread is interrupted, so the relay shuts down cleanly. |
| MissingSerialAnnotation | server/src/dev/skyflick/relay/Relay.java | 243 | 'serialVersionUID' can be annotated with '@Serial' annotation | Added @Serial. |

## Run 2 (after the fixes): 0 problems

All 20 relay tests still pass after the fixes (`RelayTest`).
