package dev.skyflick.relay;

import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Thread-safe score store. Every accepted score is appended as one JSON line, so a
 * power cut at the booth loses at most the flight that was being written.
 */
public final class ScoreBook {
    private static final Comparator<Score> RANKING =
            Comparator.comparingInt(Score::score).reversed().thenComparingLong(Score::ts);

    private final Map<String, Score> byId = new LinkedHashMap<>();
    private final Path file;
    private final List<Consumer<Score>> listeners = new CopyOnWriteArrayList<>();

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
    public boolean add(Score s) throws IOException {
        synchronized (this) {
            if (byId.containsKey(s.id())) {
                return false;
            }
            byId.put(s.id(), s);
            if (file != null) {
                try (BufferedWriter w = Files.newBufferedWriter(file, StandardCharsets.UTF_8,
                        StandardOpenOption.CREATE, StandardOpenOption.APPEND)) {
                    w.write(s.toJson());
                    w.newLine();
                }
            }
        }
        for (Consumer<Score> l : listeners) {
            l.accept(s);
        }
        return true;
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

    public synchronized int clearDay(String day) throws IOException {
        int before = byId.size();
        byId.values().removeIf(s -> s.day().equals(day));
        if (file != null) {
            List<String> lines = new ArrayList<>();
            for (Score s : byId.values()) {
                lines.add(s.toJson());
            }
            Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
            Files.write(tmp, lines, StandardCharsets.UTF_8);
            Files.move(tmp, file, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        }
        return before - byId.size();
    }

    public void onAdd(Consumer<Score> listener) {
        listeners.add(listener);
    }

    public void removeListener(Consumer<Score> listener) {
        listeners.remove(listener);
    }
}
