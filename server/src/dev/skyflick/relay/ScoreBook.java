package dev.skyflick.relay;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Thread-safe score store. Every accepted score is appended as one JSON line and forced to disk
 * before the station is told it was saved, so a power cut at the booth cannot lose a score that was
 * acknowledged. A half-written last line is skipped on restart and does not damage the next one.
 */
public final class ScoreBook implements AutoCloseable {
    private static final Comparator<Score> RANKING =
            Comparator.comparingInt(Score::score).reversed().thenComparingLong(Score::ts);

    private final Map<String, Score> byId = new LinkedHashMap<>();
    private final Path file;
    private FileChannel log; // opened on the first write and again after the file is rewritten

    public ScoreBook(Path file) throws IOException {
        this.file = file;
        if (file != null && Files.exists(file)) {
            for (String line : Files.readAllLines(file, StandardCharsets.UTF_8)) {
                if (line.isBlank()) {
                    continue;
                }
                try {
                    Score s = Score.fromMap(Json.parseObject(line));
                    byId.put(s.id(), s);
                } catch (IllegalArgumentException ex) {
                    System.err.println("Skipping damaged line in " + file + ": " + ex.getMessage());
                }
            }
        }
    }

    /** Adds a score. Returns false when the id is already known (clients retry safely). */
    public synchronized boolean add(Score s) throws IOException {
        if (byId.containsKey(s.id())) {
            return false;
        }
        if (file != null) {
            append(s.toJson()); // on disk first: a score is only accepted once it is safe
        }
        byId.put(s.id(), s);
        return true;
    }

    private void append(String line) throws IOException {
        if (log == null) {
            boolean tornTail = Files.exists(file) && Files.size(file) > 0 && !endsWithNewline(file);
            log = FileChannel.open(file, StandardOpenOption.CREATE, StandardOpenOption.WRITE, StandardOpenOption.APPEND);
            if (tornTail) {
                write("\n"); // a power cut left half a line: start the next score on a line of its own
            }
        }
        write(line + "\n");
        log.force(false);
    }

    private void write(String text) throws IOException {
        ByteBuffer buf = ByteBuffer.wrap(text.getBytes(StandardCharsets.UTF_8));
        int expected = buf.remaining();
        int written = 0;
        while (buf.hasRemaining()) {
            written += log.write(buf);
        }
        if (written != expected) {
            throw new IOException("short write to " + file + ": " + written + " of " + expected + " bytes");
        }
    }

    private static boolean endsWithNewline(Path file) throws IOException {
        try (FileChannel ch = FileChannel.open(file, StandardOpenOption.READ)) {
            ByteBuffer last = ByteBuffer.allocate(1);
            ch.read(last, ch.size() - 1);
            return last.get(0) == '\n';
        }
    }

    public synchronized List<Score> day(String day) {
        List<Score> out = new ArrayList<>();
        for (Score s : byId.values()) {
            if (s.day().equals(day)) {
                out.add(s);
            }
        }
        out.sort(RANKING);
        return out;
    }

    public List<Score> top(String day, int limit) {
        List<Score> d = day(day);
        return d.subList(0, Math.min(limit, d.size()));
    }

    public int rankOf(Score s) {
        return day(s.day()).indexOf(s) + 1;
    }

    public synchronized int size() {
        return byId.size();
    }

    /** Staff: takes one score off the board. Returns false when the id is not known. */
    public synchronized boolean remove(String id) throws IOException {
        if (byId.remove(id) == null) {
            return false;
        }
        rewrite();
        return true;
    }

    public synchronized int clearDay(String day) throws IOException {
        int before = byId.size();
        byId.values().removeIf(s -> s.day().equals(day));
        if (byId.size() != before) {
            rewrite();
        }
        return before - byId.size();
    }

    /** Writes the whole file again through a temporary file, so a crash leaves the old or the new one. */
    private void rewrite() throws IOException {
        if (file == null) {
            return;
        }
        close(); // Windows will not replace a file that is still open
        List<String> lines = new ArrayList<>();
        for (Score s : byId.values()) {
            lines.add(s.toJson());
        }
        Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
        Files.write(tmp, lines, StandardCharsets.UTF_8);
        try {
            Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException e) {
            Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    @Override
    public synchronized void close() throws IOException {
        if (log != null) {
            log.close();
            log = null;
        }
    }
}
