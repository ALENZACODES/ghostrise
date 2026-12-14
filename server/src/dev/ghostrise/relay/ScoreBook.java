package dev.ghostrise.relay;

import java.io.BufferedReader;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Thread-safe score journal. Scores, removals and day resets are forced to the same append-only
 * file before memory changes or the station receives a success response. Existing score-only
 * files can be read unchanged. Removal records keep delayed retries from restoring staff removals.
 */
public final class ScoreBook implements AutoCloseable {
    private static final Comparator<Score> RANKING =
            Comparator.comparingInt(Score::score).reversed().thenComparingLong(Score::ts).thenComparing(Score::id);

    private final Map<String, Score> byId = new LinkedHashMap<>();
    private final Map<String, String> removedIds = new LinkedHashMap<>(); // id -> day, including cleared scores
    private final Map<String, Long> clearedAt = new LinkedHashMap<>();
    private final Path file;
    private final JournalIO io;
    private FileChannel log;
    private IOException recoveryFailure;

    public ScoreBook(Path file) throws IOException {
        this(file, new JournalIO());
    }

    // Tests replace only the disk boundary to fail a real write, force or rollback deterministically.
    ScoreBook(Path file, JournalIO io) throws IOException {
        this.file = file;
        this.io = io;
        if (file != null && Files.exists(file)) {
            try (BufferedReader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (line.isBlank()) {
                        continue;
                    }
                    try {
                        replay(Json.parseObject(line));
                    } catch (IllegalArgumentException ex) {
                        System.err.println("Skipping damaged line in " + file + ": " + ex.getMessage());
                    }
                }
            }
        }
    }

    private void replay(Map<String, Object> record) {
        Object op = record.get("op");
        if (op == null) {
            Score s = Score.fromMap(record);
            if (!retired(s)) {
                byId.putIfAbsent(s.id(), s);
            }
        } else if (op.equals("remove")) {
            String id = text(record, "id"), day = text(record, "day");
            if (!id.matches("[a-z0-9]{4,24}")) {
                throw new IllegalArgumentException("bad removed id");
            }
            checkDay(day);
            byId.remove(id);
            removedIds.put(id, day);
        } else if (op.equals("clear")) {
            String day = text(record, "day");
            checkDay(day);
            Object value = record.get("at");
            if (!(value instanceof Double at) || !Double.isFinite(at) || at < 1 || at > 9_007_199_254_740_991d
                    || at != Math.floor(at)) {
                throw new IllegalArgumentException("bad reset time");
            }
            applyClear(day, at.longValue());
        } else {
            throw new IllegalArgumentException("unknown journal operation");
        }
    }

    private static String text(Map<String, Object> record, String key) {
        if (!(record.get(key) instanceof String value)) {
            throw new IllegalArgumentException("missing " + key);
        }
        return value;
    }

    static void checkDay(String day) {
        try {
            LocalDate.parse(day);
        } catch (DateTimeException invalid) {
            throw new IllegalArgumentException("bad day", invalid);
        }
    }

    /** Adds a score. Known or retired ids return false, so retries cannot replace or revive them. */
    public synchronized boolean add(Score s) throws IOException {
        if (byId.containsKey(s.id()) || retired(s)) {
            return false;
        }
        append(s.toJson());
        byId.put(s.id(), s);
        return true;
    }

    /** Staff removals also reject old offline scores from a day cleared before they were uploaded. */
    public synchronized boolean retired(Score s) {
        if (byId.containsKey(s.id())) {
            return false; // a duplicate refers to the stored score, whatever fields the retry contains
        }
        long cutoff = clearedAt(s.day());
        return removedIds.containsKey(s.id()) || (cutoff > 0 && s.ts() <= cutoff);
    }

    private void append(String line) throws IOException {
        if (recoveryFailure != null) {
            throw new IOException("Score log recovery failed; restart the relay before saving again", recoveryFailure);
        }
        if (file == null) {
            return;
        }
        if (log == null) {
            log = FileChannel.open(file, StandardOpenOption.CREATE, StandardOpenOption.READ, StandardOpenOption.WRITE);
        }
        long start = log.size();
        try {
            boolean tornTail = start > 0 && !endsWithNewline(start);
            log.position(start);
            ByteBuffer bytes = ByteBuffer.wrap(((tornTail ? "\n" : "") + line + "\n").getBytes(StandardCharsets.UTF_8));
            while (bytes.hasRemaining()) {
                if (io.write(log, bytes) <= 0) {
                    throw new IOException("No progress writing score log");
                }
            }
            io.force(log);
        } catch (IOException failure) {
            // A failed or partial append must not be joined to the next score. If rollback cannot be
            // confirmed, stop accepting writes; reopening the journal reconciles the actual file.
            try {
                io.truncate(log, start);
                io.force(log);
            } catch (IOException rollback) {
                failure.addSuppressed(rollback);
                recoveryFailure = rollback;
            }
            try {
                close();
            } catch (IOException closing) {
                failure.addSuppressed(closing);
                recoveryFailure = closing;
            }
            throw failure;
        }
    }

    private boolean endsWithNewline(long size) throws IOException {
        ByteBuffer last = ByteBuffer.allocate(1);
        if (log.read(last, size - 1) != 1) {
            throw new IOException("Could not read score log tail");
        }
        return last.get(0) == '\n';
    }

    public synchronized List<Score> day(String day) {
        return day(day, null, null);
    }

    public synchronized List<Score> day(String day, String sky, String rules) {
        Score.checkContext(sky, rules);
        List<Score> out = new ArrayList<>();
        for (Score s : byId.values()) {
            if (s.day().equals(day) && s.matches(sky, rules)) {
                out.add(s);
            }
        }
        out.sort(RANKING);
        return out;
    }

    public List<Score> top(String day, int limit) {
        List<Score> d = day(day);
        return d.subList(0, Math.max(0, Math.min(limit, d.size())));
    }

    public synchronized int rankOf(Score s) {
        Score stored = byId.get(s.id());
        if (stored == null) {
            return 0;
        }
        List<Score> sameSky = day(stored.day()).stream()
                .filter(entry -> entry.sky().equals(stored.sky()) && entry.rules().equals(stored.rules())).toList();
        return sameSky.indexOf(stored) + 1;
    }

    public synchronized int size() {
        return byId.size();
    }

    /** Staff: the durable removal is written before the visible board changes. */
    public synchronized boolean remove(String id) throws IOException {
        Score s = byId.get(id);
        if (s == null) {
            return false;
        }
        append("{\"op\":\"remove\",\"id\":" + Json.quote(id) + ",\"day\":" + Json.quote(s.day()) + "}");
        byId.remove(id);
        removedIds.put(id, s.day());
        return true;
    }

    public synchronized int clearDay(String day) throws IOException {
        checkDay(day);
        long at = Math.max(System.currentTimeMillis(), clearedAt(day));
        // Even an empty day needs a durable cutoff for scores still queued at offline stations.
        append("{\"op\":\"clear\",\"day\":" + Json.quote(day) + ",\"at\":" + at + "}");
        return applyClear(day, at);
    }

    private int applyClear(String day, long at) {
        int before = byId.size();
        byId.values().removeIf(s -> {
            if (!s.day().equals(day)) {
                return false;
            }
            removedIds.put(s.id(), day);
            return true;
        });
        clearedAt.merge(day, at, Math::max);
        return before - byId.size();
    }

    public synchronized long clearedAt(String day) {
        return clearedAt.getOrDefault(day, 0L);
    }

    /** One consistent view, including deletion history when the ranked list has to be truncated. */
    public synchronized Snapshot snapshot(String day, int limit) {
        return snapshot(day, limit, null, null);
    }

    /** Context filtering happens before the limit, so another sky cannot crowd this one out. */
    public synchronized Snapshot snapshot(String day, int limit, String sky, String rules) {
        List<Score> all = day(day, sky, rules);
        List<String> removed = removedIds.entrySet().stream().filter(e -> e.getValue().equals(day)).map(Map.Entry::getKey).toList();
        int end = Math.max(0, Math.min(limit, all.size()));
        return new Snapshot(List.copyOf(all.subList(0, end)), removed, clearedAt(day), all.size(), end == all.size());
    }

    public record Snapshot(List<Score> scores, List<String> removed, long clearedAt, int count, boolean complete) {
    }

    @Override
    public synchronized void close() throws IOException {
        FileChannel open = log;
        log = null;
        if (open != null) {
            open.close();
        }
    }

    static class JournalIO {
        int write(FileChannel channel, ByteBuffer bytes) throws IOException {
            return channel.write(bytes);
        }

        void force(FileChannel channel) throws IOException {
            channel.force(true);
        }

        void truncate(FileChannel channel, long size) throws IOException {
            channel.truncate(size);
        }
    }
}

