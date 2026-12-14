package dev.ghostrise.relay;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.Serial;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.StringJoiner;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * GHOSTRISE booth relay: one small Java process on the booth laptop.
 * <ul>
 *   <li>serves the game and the leaderboard screen to every device on the local network,</li>
 *   <li>collects scores from every play station into one shared board,</li>
 *   <li>pushes each new score, removed score and day reset to open leaderboard screens with
 *       Server-Sent Events.</li>
 * </ul>
 * No internet, no database and no dependencies: just the JDK.
 *
 * <p>Two optional keys, both read from the environment: {@code GHOSTRISE_STATION_KEY} must then come
 * with every posted score (so a phone on the venue network cannot put a score on the big screen),
 * and {@code GHOSTRISE_STAFF_KEY} allows removing one score or clearing a day.
 */
public final class Relay {
    private static final int MAX_BODY = 4096;
    private static final int MAX_SCREENS = 64;
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html; charset=utf-8", "js", "text/javascript; charset=utf-8",
            "css", "text/css; charset=utf-8", "svg", "image/svg+xml", "png", "image/png",
            "json", "application/json", "webmanifest", "application/manifest+json", "gif", "image/gif");
    /** Only the game's own files are served: nothing else in the folder is anyone's business. */
    private static final Set<String> ROOT_FILES = Set.of("index.html", "board.html", "sw.js", "manifest.webmanifest", "icon.svg");
    private static final Set<String> WEB_DIRS = Set.of("css", "js", "media");
    /** Added to the pages this relay serves, so the game knows a relay is there without asking. */
    static final String MARKER = "<meta name=\"skyflick-relay\" content=\"1\">";

    private final AtomicInteger dropped = new AtomicInteger();
    private final Set<BlockingQueue<String>> screens = ConcurrentHashMap.newKeySet();
    private final ScoreBook book;
    private final Path webRoot;
    private final String staffKey;
    private final String stationKey;
    private HttpServer server;
    private ExecutorService pool;

    public Relay(ScoreBook book, Path webRoot, String staffKey) {
        this(book, webRoot, staffKey, "");
    }

    public Relay(ScoreBook book, Path webRoot, String staffKey, String stationKey) {
        this.book = book;
        this.webRoot = webRoot.toAbsolutePath().normalize();
        this.staffKey = staffKey == null ? "" : staffKey;
        this.stationKey = stationKey == null ? "" : stationKey;
    }

    public static void main(String[] args) throws IOException {
        int port = Integer.parseInt(arg(args, "--port", "8090"));
        Path web = Path.of(arg(args, "--web", ".."));
        // Score files and keys from before the rename (SKYFLICK) still work.
        boolean oldFile = !Files.exists(Path.of("ghostrise-scores.jsonl")) && Files.exists(Path.of("skyflick-scores.jsonl"));
        Path data = Path.of(arg(args, "--data", oldFile ? "skyflick-scores.jsonl" : "ghostrise-scores.jsonl"));
        String staff = env("GHOSTRISE_STAFF_KEY", "SKYFLICK_STAFF_KEY");
        String station = env("GHOSTRISE_STATION_KEY", "SKYFLICK_STATION_KEY");
        ScoreBook book = new ScoreBook(data);
        Relay relay = new Relay(book, web, staff, station);
        relay.start(port);
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            relay.stop();
            try {
                book.close();
            } catch (IOException e) {
                System.err.println("Could not close the scores file: " + e.getMessage());
            }
        }));
        System.out.print(relay.banner(data, lanAddresses()));
    }

    private static String arg(String[] args, String name, String def) {
        for (int i = 0; i < args.length - 1; i++) {
            if (args[i].equals(name)) {
                return args[i + 1];
            }
        }
        return def;
    }

    /** What staff see when the relay starts: the exact links to open on each machine. */
    String banner(Path data, List<String> addresses) {
        String key = stationKey.isEmpty() ? "" : "&key=" + URLEncoder.encode(stationKey, StandardCharsets.UTF_8);
        StringBuilder b = new StringBuilder("GHOSTRISE booth relay is running. " + book.size() + " scores loaded.\n\n");
        b.append("  On this laptop    http://localhost:").append(port()).append("/?booth").append(key).append('\n');
        if (addresses.isEmpty()) {
            b.append("  No local network found. Connect this laptop to the booth network and start again\n");
            b.append("  to get the links for the other machines.\n");
        }
        for (String a : addresses) {
            b.append("  Play stations     http://").append(a).append(':').append(port()).append("/?booth").append(key).append('\n');
            b.append("  Big screen        http://").append(a).append(':').append(port()).append("/board.html\n");
            b.append("  Staff screen      http://").append(a).append(':').append(port()).append("/board.html?staff\n");
        }
        b.append("\n  Scores file       ").append(data.toAbsolutePath()).append('\n');
        b.append("  Station key       ").append(stationKey.isEmpty() ? "off (set GHOSTRISE_STATION_KEY so only your stations can post scores)" : "on").append('\n');
        b.append("  Staff key         ").append(staffKey.isEmpty() ? "off (set GHOSTRISE_STAFF_KEY to remove scores from the staff screen)" : "on").append('\n');
        b.append("\nLeave this window open. Ctrl+C stops the relay; the scores stay in the file.\n");
        return b.toString();
    }

    /** IPv4 addresses other machines on the booth network can reach this laptop on. */
    static List<String> lanAddresses() {
        List<String> out = new ArrayList<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) {
                    continue;
                }
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) {
                        out.add(a.getHostAddress());
                    }
                }
            }
        } catch (SocketException e) {
            // no network information: the banner says so
        }
        Collections.sort(out);
        return out;
    }

    public void start(int port) throws IOException {
        server = HttpServer.create(new InetSocketAddress(port), 64);
        pool = Executors.newVirtualThreadPerTaskExecutor();
        server.setExecutor(pool);
        server.createContext("/api/health", this::health);
        server.createContext("/api/scores", this::scores);
        server.createContext("/api/events", this::events);
        server.createContext("/", this::files);
        server.start();
    }

    public int port() {
        return server.getAddress().getPort();
    }

    /** Stops the server and ends every open event stream at once. */
    public void stop() {
        server.stop(0);
        pool.shutdownNow(); // interrupts the stream handlers; without this each would linger until its next ping
    }

    /** Leaderboard screens connected right now. */
    public int screens() {
        return screens.size();
    }

    /** Events that could not be queued for a stalled screen since the relay started. */
    public int dropped() {
        return dropped.get();
    }

    private void health(HttpExchange ex) throws IOException {
        try (ex) {
            send(ex, 200, "{\"ok\":true,\"name\":\"skyflick-relay\",\"scores\":" + book.size()
                    + ",\"screens\":" + screens() + ",\"dropped\":" + dropped() + ",\"key\":" + !stationKey.isEmpty() + "}");
        }
    }

    private void scores(HttpExchange ex) throws IOException {
        try (ex) {
            Map<String, String> q;
            try {
                q = query(ex);
                ScoreBook.checkDay(q.getOrDefault("day", LocalDate.now().toString()));
                Score.checkContext(q.get("sky"), q.get("rules"));
            } catch (IllegalArgumentException bad) {
                send(ex, 400, "{\"ok\":false,\"error\":\"bad query\"}");
                return;
            }
            String day = q.getOrDefault("day", LocalDate.now().toString());
            switch (ex.getRequestMethod()) {
                case "GET" -> {
                    int limit = Math.max(1, Math.min(2000, parseInt(q.get("limit"), 50)));
                    ScoreBook.Snapshot snapshot = book.snapshot(day, limit, q.get("sky"), q.get("rules"));
                    ex.getResponseHeaders().set("X-Scores-Complete", Boolean.toString(snapshot.complete()));
                    ex.getResponseHeaders().set("X-Score-Count", Integer.toString(snapshot.count()));
                    if (snapshot.clearedAt() > 0) {
                        ex.getResponseHeaders().set("X-Cleared-At", Long.toString(snapshot.clearedAt()));
                    }
                    send(ex, 200, "1".equals(q.get("sync")) ? snapshotJson(snapshot) : array(snapshot.scores()));
                }
                case "POST" -> post(ex);
                case "DELETE" -> {
                    if (staffKey.isEmpty() || !same(staffKey, ex.getRequestHeaders().getFirst("X-Staff-Key"))) {
                        send(ex, 403, "{\"ok\":false,\"error\":\"staff key required\"}");
                        return;
                    }
                    if (q.containsKey("sky") || q.containsKey("rules")) {
                        send(ex, 400, "{\"ok\":false,\"error\":\"sky filters are read only; a day reset clears every sky\"}");
                        return;
                    }
                    String id = q.get("id");
                    int removed;
                    try {
                        synchronized (book) {
                            if (id != null) {
                                boolean found = book.remove(id);
                                removed = found ? 1 : 0;
                                if (found) {
                                    broadcast("remove", "{\"id\":" + Json.quote(id) + "}");
                                }
                            } else {
                                removed = book.clearDay(day);
                                broadcast("reset", "{\"day\":" + Json.quote(day) + ",\"clearedAt\":" + book.clearedAt(day) + "}");
                            }
                        }
                    } catch (IOException failure) {
                        unavailable(ex, failure);
                        return;
                    }
                    send(ex, 200, "{\"ok\":true,\"removed\":" + removed + "}");
                }
                default -> send(ex, 405, "{\"ok\":false}");
            }
        }
    }

    private void post(HttpExchange ex) throws IOException {
        if (!stationKey.isEmpty() && !same(stationKey, ex.getRequestHeaders().getFirst("X-Station-Key"))) {
            send(ex, 401, "{\"ok\":false,\"error\":\"station key required\"}");
            return;
        }
        byte[] body;
        try {
            body = readLimited(ex.getRequestBody());
        } catch (BodyTooLarge big) {
            send(ex, 413, "{\"ok\":false,\"error\":\"too large\"}");
            return;
        }
        Score s;
        try {
            s = Score.fromMap(Json.parseObject(new String(body, StandardCharsets.UTF_8)));
        } catch (IllegalArgumentException bad) {
            send(ex, 400, "{\"ok\":false,\"error\":" + Json.quote(bad.getMessage()) + "}");
            return;
        }
        boolean retired;
        boolean added;
        int rank;
        try {
            synchronized (book) {
                retired = book.retired(s);
                added = !retired && book.add(s);
                rank = book.rankOf(s);
                if (added) {
                    broadcast("score", s.toJson());
                }
            }
        } catch (IOException failure) {
            unavailable(ex, failure);
            return;
        }
        if (retired) {
            send(ex, 410, "{\"ok\":false,\"removed\":true,\"error\":\"score removed by staff\"}");
            return;
        }
        send(ex, added ? 201 : 200, "{\"ok\":true,\"added\":" + added + ",\"rank\":" + rank + "}");
    }

    private static void unavailable(HttpExchange ex, IOException failure) throws IOException {
        System.err.println("Could not confirm score log write: " + failure.getMessage());
        ex.getResponseHeaders().set("Retry-After", "5");
        send(ex, 503, "{\"ok\":false,\"error\":\"score log unavailable; keep the score queued\"}");
    }

    /** Compares two keys without stopping at the first different character. */
    private static boolean same(String expected, String given) {
        return given != null && MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), given.getBytes(StandardCharsets.UTF_8));
    }

    private void events(HttpExchange ex) throws IOException {
        if (screens.size() >= MAX_SCREENS) {
            try (ex) {
                send(ex, 503, "{\"ok\":false,\"error\":\"too many screens\"}");
            }
            return;
        }
        Headers h = ex.getResponseHeaders();
        h.set("Content-Type", "text/event-stream");
        h.set("Cache-Control", "no-cache");
        ex.sendResponseHeaders(200, 0);
        BlockingQueue<String> queue = new LinkedBlockingQueue<>(256);
        addScreen(queue);
        try (OutputStream out = ex.getResponseBody()) {
            out.write("retry: 2000\n\n".getBytes(StandardCharsets.UTF_8));
            out.flush();
            while (!Thread.currentThread().isInterrupted()) {
                String next = queue.poll(15, TimeUnit.SECONDS);
                out.write((next == null ? ": ping\n\n" : next).getBytes(StandardCharsets.UTF_8));
                out.flush();
            }
        } catch (IOException | InterruptedException closed) {
            // the screen was closed, or stop() interrupted this handler
        } finally {
            screens.remove(queue);
            ex.close();
        }
    }

    void addScreen(BlockingQueue<String> queue) {
        screens.add(queue);
    }

    /** Queues one event for every open screen. A stalled screen misses it and catches up on its next poll. */
    void broadcast(String event, String json) {
        String frame = "event: " + event + "\ndata: " + json + "\n\n";
        for (BlockingQueue<String> q : screens) {
            if (!q.offer(frame)) {
                dropped.incrementAndGet(); // reported by /api/health
            }
        }
    }

    private void files(HttpExchange ex) throws IOException {
        try (ex) {
            String raw = ex.getRequestURI().getPath();
            String rel = raw.equals("/") ? "index.html" : raw.substring(1);
            Path p;
            String name;
            try {
                Path relPath = Path.of(rel).normalize();
                if (relPath.isAbsolute() || relPath.startsWith("..") || relPath.getNameCount() == 0) {
                    send(ex, 404, "{\"ok\":false,\"error\":\"not found\"}");
                    return;
                }
                String first = relPath.getName(0).toString();
                name = relPath.getFileName().toString();
                boolean allowed = relPath.getNameCount() == 1 ? ROOT_FILES.contains(first) : WEB_DIRS.contains(first);
                p = webRoot.resolve(relPath).normalize();
                if (!allowed || !p.startsWith(webRoot) || !Files.isRegularFile(p)) {
                    send(ex, 404, "{\"ok\":false,\"error\":\"not found\"}");
                    return;
                }
            } catch (InvalidPathException bad) {
                send(ex, 400, "{\"ok\":false,\"error\":\"bad path\"}");
                return;
            }
            String ext = name.contains(".") ? name.substring(name.lastIndexOf('.') + 1) : "";
            String type = TYPES.get(ext);
            if (type == null) {
                send(ex, 404, "{\"ok\":false,\"error\":\"not found\"}");
                return;
            }
            byte[] bytes = Files.readAllBytes(p);
            if (ext.equals("html")) {
                bytes = new String(bytes, StandardCharsets.UTF_8).replaceFirst("<head>", "<head>\n" + MARKER).getBytes(StandardCharsets.UTF_8);
            }
            ex.getResponseHeaders().set("Content-Type", type);
            ex.getResponseHeaders().set("Cache-Control", "no-cache");
            ex.sendResponseHeaders(200, bytes.length);
            ex.getResponseBody().write(bytes);
        }
    }

    static String array(List<Score> list) {
        StringJoiner j = new StringJoiner(",", "[", "]");
        for (Score s : list) {
            j.add(s.toJson());
        }
        return j.toString();
    }

    private static String snapshotJson(ScoreBook.Snapshot snapshot) {
        StringJoiner removed = new StringJoiner(",", "[", "]");
        for (String id : snapshot.removed()) {
            removed.add(Json.quote(id));
        }
        return "{\"scores\":" + array(snapshot.scores()) + ",\"removed\":" + removed
                + ",\"clearedAt\":" + snapshot.clearedAt() + ",\"count\":" + snapshot.count()
                + ",\"complete\":" + snapshot.complete() + "}";
    }

    private static void send(HttpExchange ex, int code, String body) throws IOException {
        byte[] b = body.getBytes(StandardCharsets.UTF_8);
        Headers h = ex.getResponseHeaders();
        h.set("Cache-Control", "no-store");
        if (!h.containsKey("Content-Type")) {
            h.set("Content-Type", "application/json; charset=utf-8");
        }
        ex.sendResponseHeaders(code, b.length);
        ex.getResponseBody().write(b);
    }

    private static Map<String, String> query(HttpExchange ex) {
        Map<String, String> m = new HashMap<>();
        String q = ex.getRequestURI().getRawQuery();
        if (q == null) {
            return m;
        }
        for (String pair : q.split("&")) {
            int eq = pair.indexOf('=');
            if (eq > 0) {
                m.put(URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8),
                        URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8));
            }
        }
        return m;
    }

    private static int parseInt(String s, int def) {
        try {
            return s == null ? def : Integer.parseInt(s);
        } catch (NumberFormatException e) {
            return def;
        }
    }

    private static byte[] readLimited(InputStream in) throws IOException {
        byte[] b = in.readNBytes(MAX_BODY + 1);
        if (b.length > MAX_BODY) {
            throw new BodyTooLarge();
        }
        return b;
    }

    private static final class BodyTooLarge extends IOException {
        @Serial
        private static final long serialVersionUID = 1L;
    }

    private static String env(String name, String oldName) {
        String v = System.getenv(name);
        if (v == null || v.isEmpty()) v = System.getenv(oldName);
        return v == null ? "" : v;
    }
}
