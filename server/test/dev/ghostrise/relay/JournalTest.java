package dev.ghostrise.relay;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

/** Real-file fault tests and reconnect checks for the durable score journal. */
final class JournalTest {
    private static final String DAY = "2027-01-12";

    private JournalTest() {
    }

    static void run(Path dir) throws Exception {
        runFiles(dir);
        snapshotAndRestart(dir);
        failedHttpWrite(dir);
    }

    /** File-only checks for environments where opening a listening socket is not appropriate. */
    static void runFiles(Path dir) throws Exception {
        failedWrites(dir);
        uncertainRollback(dir);
        deletionHistory(dir);
        contextPersistence(dir);
    }

    private static void contextPersistence(Path dir) throws Exception {
        Path file = dir.resolve("journal-context.jsonl");
        Score contextual = RelayTest.contextualScore("savedsky", 1234, "BOOTH-A", "sky-v2", RelayTest.pace(1234));
        Score legacy = score("oldsky1", 2);
        try (ScoreBook book = new ScoreBook(file)) {
            book.add(contextual);
            book.add(legacy);
        }
        try (ScoreBook book = new ScoreBook(file)) {
            ScoreBook.Snapshot scoped = book.snapshot(DAY, 2000, "BOOTH-A", "sky-v2");
            RelayTest.check("journal restart keeps the recorded pace and original context exactly",
                    scoped.count() == 1 && scoped.scores().getFirst().equals(contextual));
            RelayTest.check("journal restart preserves an unlabelled legacy score outside the scoped board",
                    book.day(DAY).size() == 2 && book.day(DAY).stream()
                            .filter(s -> s.id().equals(legacy.id())).allMatch(s -> s.sky().isEmpty() && s.rules().isEmpty()));
        }
    }

    private static Score score(String id, long ts) {
        return RelayTest.score(id, "TST", 100, ts);
    }

    @FunctionalInterface
    private interface IOAction {
        void run() throws IOException;
    }

    private static boolean fails(IOAction action) {
        try {
            action.run();
            return false;
        } catch (IOException expected) {
            return true;
        }
    }

    /** These faults act on a real FileChannel; the rollback and restart read real bytes. */
    private static final class Faults extends ScoreBook.JournalIO {
        int bytesUntilFailure = -1;
        int maxChunk = Integer.MAX_VALUE;
        volatile boolean noProgress;
        volatile boolean failForce;
        volatile boolean failRollback;

        @Override
        int write(FileChannel channel, ByteBuffer bytes) throws IOException {
            if (noProgress) {
                noProgress = false;
                return 0;
            }
            if (bytesUntilFailure == 0) {
                bytesUntilFailure = -1;
                throw new IOException("injected partial write failure");
            }
            int oldLimit = bytes.limit();
            int amount = Math.min(bytes.remaining(), maxChunk);
            if (bytesUntilFailure >= 0) {
                amount = Math.min(amount, bytesUntilFailure);
            }
            bytes.limit(bytes.position() + amount);
            try {
                int written = super.write(channel, bytes);
                if (bytesUntilFailure > 0) {
                    bytesUntilFailure -= written;
                }
                return written;
            } finally {
                bytes.limit(oldLimit);
            }
        }

        @Override
        void force(FileChannel channel) throws IOException {
            if (failForce) {
                failForce = false;
                throw new IOException("injected force failure");
            }
            super.force(channel);
        }

        @Override
        void truncate(FileChannel channel, long size) throws IOException {
            if (failRollback) {
                throw new IOException("injected rollback failure");
            }
            super.truncate(channel, size);
        }
    }

    private static void failedWrites(Path dir) throws Exception {
        Path file = dir.resolve("journal-faults.jsonl");
        Faults io = new Faults();
        try (ScoreBook book = new ScoreBook(file, io)) {
            io.maxChunk = 7;
            book.add(score("fault1", 1));
            RelayTest.check("short successful writes are completed before acceptance", RelayTest.sizeOnDisk(file) == 1);
            byte[] before = Files.readAllBytes(file);
            io.bytesUntilFailure = 13;
            RelayTest.check("a partial append failure leaves memory and previous file bytes intact",
                    fails(() -> book.add(score("fault2", 2))) && book.size() == 1
                            && Arrays.equals(before, Files.readAllBytes(file)));
            RelayTest.check("the next retry after a partial write survives reopening",
                    book.add(score("fault2", 2)) && RelayTest.sizeOnDisk(file) == 2);

            before = Files.readAllBytes(file);
            io.failForce = true;
            RelayTest.check("a failed removal force leaves both the board and the journal unchanged",
                    fails(() -> book.remove("fault1")) && book.size() == 2 && !book.retired(score("fault1", 1))
                            && Arrays.equals(before, Files.readAllBytes(file)));
            io.bytesUntilFailure = 8;
            RelayTest.check("a failed day reset keeps scores and the previous cutoff",
                    fails(() -> book.clearDay(DAY)) && book.size() == 2 && book.clearedAt(DAY) == 0
                            && Arrays.equals(before, Files.readAllBytes(file)));

            io.noProgress = true;
            long start = System.nanoTime();
            boolean stopped = fails(() -> book.add(score("fault3", 3)));
            RelayTest.check("a zero-byte write fails promptly instead of spinning",
                    stopped && (System.nanoTime() - start) < 1_000_000_000L && book.size() == 2
                            && Arrays.equals(before, Files.readAllBytes(file)));
            book.remove("fault1");
            RelayTest.check("a failed removal can be retried and becomes durable", book.size() == 1 && RelayTest.sizeOnDisk(file) == 1);
        }
    }

    private static void uncertainRollback(Path dir) throws Exception {
        Path file = dir.resolve("journal-uncertain.jsonl");
        Faults io = new Faults();
        try (ScoreBook book = new ScoreBook(file, io)) {
            book.add(score("safe1", 1));
            io.failForce = true;
            io.failRollback = true;
            boolean firstFailed = fails(() -> book.add(score("maybe1", 2)));
            byte[] afterFailure = Files.readAllBytes(file);
            io.failRollback = false;
            RelayTest.check("an uncertain rollback refuses further writes until restart",
                    firstFailed && fails(() -> book.add(score("later1", 3))) && book.size() == 1
                            && Arrays.equals(afterFailure, Files.readAllBytes(file)));
        }
        try (ScoreBook restarted = new ScoreBook(file)) {
            RelayTest.check("restart reconciles a complete unconfirmed append and permits a safe retry",
                    restarted.size() == 2 && !restarted.add(score("maybe1", 2)) && restarted.add(score("later1", 3)));
        }
    }

    private static void deletionHistory(Path dir) throws Exception {
        Path file = dir.resolve("journal-removals.jsonl");
        long cutoff;
        try (ScoreBook book = new ScoreBook(file)) {
            book.add(score("gone1", 1));
            book.remove("gone1");
            book.add(score("clear1", 2));
            Score otherDay = new Score("other1", "2027-01-13", "TST", 1, 100, 90, 300, 200, 4, 0);
            book.add(otherDay);
            book.clearDay(DAY);
            cutoff = book.clearedAt(DAY);
        }
        try (ScoreBook book = new ScoreBook(file)) {
            RelayTest.check("removed ids stay retired after restart even if a retry changes its fields",
                    book.retired(RelayTest.score("gone1", "NEW", 99999, cutoff + 1))
                            && !book.add(RelayTest.score("gone1", "NEW", 99999, cutoff + 1)));
            RelayTest.check("a clear cutoff survives restart and rejects an old score never received before",
                    book.clearedAt(DAY) == cutoff && !book.add(score("queued1", cutoff)) && book.retired(score("queued1", cutoff - 1)));
            RelayTest.check("new scores after a clear are accepted and a different day is preserved",
                    book.add(score("fresh1", cutoff + 1)) && book.day(DAY).size() == 1 && book.day("2027-01-13").size() == 1);
            ScoreBook.Snapshot snapshot = book.snapshot(DAY, 2000);
            RelayTest.check("reconnect snapshots carry deletion history and the cutoff together",
                    snapshot.removed().contains("gone1") && snapshot.removed().contains("clear1")
                            && snapshot.clearedAt() == cutoff && snapshot.count() == 1 && snapshot.complete());
            book.clearDay("2027-01-14");
        }
        try (ScoreBook book = new ScoreBook(file)) {
            RelayTest.check("clearing an empty day still persists a cutoff for offline stations",
                    book.clearedAt("2027-01-14") > 0);
        }
    }

    private static void snapshotAndRestart(Path dir) throws Exception {
        try (ScoreBook book = new ScoreBook(null); HttpClient client = HttpClient.newHttpClient()) {
            for (int i = 0; i < 2001; i++) {
                book.add(RelayTest.score("snap" + i, "TST", i, i + 1));
            }
            Relay relay = new Relay(book, dir, "staff");
            relay.start(0);
            String base = "http://127.0.0.1:" + relay.port();
            try {
                HttpResponse<String> response = RelayTest.send(client, HttpRequest.newBuilder(URI.create(base + "/api/scores?sync=1&limit=2000&day=" + DAY)));
                RelayTest.check("a bounded snapshot explicitly reports an incomplete 2001-score day",
                        response.body().contains("\"count\":2001") && response.body().contains("\"complete\":false")
                                && response.headers().firstValue("X-Scores-Complete").orElse("").equals("false")
                                && response.body().split("\"id\":", -1).length - 1 == 2000);
                book.remove("snap2000");
                String caughtUp = RelayTest.get(client, base + "/api/scores?sync=1&limit=2000&day=" + DAY);
                RelayTest.check("a disconnected screen can learn a missed removal on a large day",
                        caughtUp.contains("\"removed\":[\"snap2000\"]") && caughtUp.contains("\"count\":2000")
                                && caughtUp.contains("\"complete\":true") && !caughtUp.contains("\"id\":\"snap2000\""));
            } finally {
                relay.stop();
            }
        }

        Path file = dir.resolve("journal-http-restart.jsonl");
        try (ScoreBook book = new ScoreBook(file)) {
            book.add(score("last1", 1));
            book.remove("last1");
            book.clearDay("2027-01-13");
        }
        try (ScoreBook book = new ScoreBook(file); HttpClient client = HttpClient.newHttpClient()) {
            Relay relay = new Relay(book, dir, "staff");
            relay.start(0);
            String base = "http://127.0.0.1:" + relay.port();
            try {
                String snapshot = RelayTest.get(client, base + "/api/scores?sync=1&limit=2000&day=" + DAY);
                RelayTest.check("a missed deletion of the final score remains visible after relay restart",
                        snapshot.contains("\"scores\":[]") && snapshot.contains("\"removed\":[\"last1\"]")
                                && snapshot.contains("\"complete\":true"));
                HttpResponse<String> retry = RelayTest.send(client, RelayTest.post(base, RelayTest.entry("last1", "NEW", 99999, System.currentTimeMillis())));
                RelayTest.check("HTTP 410 retires a delayed retry of a removed id without restoring it",
                        retry.statusCode() == 410 && retry.body().contains("\"removed\":true") && book.size() == 0);
                HttpResponse<String> cleared = RelayTest.send(client, HttpRequest.newBuilder(URI.create(base + "/api/scores?day=2027-01-13")));
                RelayTest.check("the clear header remains present after relay restart",
                        cleared.headers().firstValue("X-Cleared-At").isPresent());
            } finally {
                relay.stop();
            }
        }
    }

    private static void failedHttpWrite(Path dir) throws Exception {
        Faults io = new Faults();
        Path file = dir.resolve("journal-http-failure.jsonl");
        try (ScoreBook book = new ScoreBook(file, io); HttpClient client = HttpClient.newHttpClient()) {
            book.add(score("saved1", 1));
            Relay relay = new Relay(book, dir, "staff");
            relay.start(0);
            String base = "http://127.0.0.1:" + relay.port();
            try {
                io.failForce = true;
                HttpResponse<String> rejected = RelayTest.send(client, RelayTest.post(base, RelayTest.entry("retry1", "NEW", 1000, 2)));
                RelayTest.check("a failed score write returns retryable 503 and does not change the board",
                        rejected.statusCode() == 503 && book.size() == 1 && RelayTest.sizeOnDisk(file) == 1);
                io.failForce = true;
                HttpResponse<String> remove = RelayTest.send(client, HttpRequest.newBuilder(URI.create(base + "/api/scores?id=saved1"))
                        .header("X-Staff-Key", "staff").DELETE());
                RelayTest.check("a failed staff write returns 503 with its score still visible",
                        remove.statusCode() == 503 && book.size() == 1 && !book.retired(score("saved1", 1)));
                HttpResponse<String> accepted = RelayTest.send(client, RelayTest.post(base, RelayTest.entry("retry1", "NEW", 1000, 2)));
                RelayTest.check("a station can retry after disk recovery without losing its score",
                        accepted.statusCode() == 201 && book.size() == 2 && RelayTest.sizeOnDisk(file) == 2);
            } finally {
                relay.stop();
            }
        }
    }
}

