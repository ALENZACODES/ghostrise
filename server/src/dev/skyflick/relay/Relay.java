package dev.skyflick.relay;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.Serial;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.StringJoiner;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;

/**
 * SKYFLICK booth relay: one small Java process on the booth laptop.
 * <ul>
 *   <li>serves the game and the leaderboard screen to every device on the local network,</li>
 *   <li>collects scores from every play station into one shared board,</li>
 *   <li>pushes each new score to open leaderboard screens with Server-Sent Events.</li>
 * </ul>
 * No internet, no database and no dependencies: just the JDK.
 */
public final class Relay {
    private static final int MAX_BODY = 4096;
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html; charset=utf-8", "js", "text/javascript; charset=utf-8",
            "css", "text/css; charset=utf-8", "svg", "image/svg+xml", "png", "image/png",
            "json", "application/json", "webmanifest", "application/manifest+json", "gif", "image/gif");

    private final AtomicInteger dropped = new AtomicInteger();
    private final ScoreBook book;
    private final Path webRoot;
    private final String staffKey;
    private HttpServer server;

    public Relay(ScoreBook book, Path webRoot, String staffKey) {
        this.book = book;
        this.webRoot = webRoot.toAbsolutePath().normalize();
        this.staffKey = staffKey;
    }

    public static void main(String[] args) throws IOException {
        int port = Integer.parseInt(arg(args, "--port", "8090"));
        Path web = Path.of(arg(args, "--web", ".."));
        Path data = Path.of(arg(args, "--data", "skyflick-scores.jsonl"));
        String key = System.getenv().getOrDefault("SKYFLICK_STAFF_KEY", "");
        Relay relay = new Relay(new ScoreBook(data), web, key);
        relay.start(port);
        System.out.println("SKYFLICK relay on http://0.0.0.0:" + relay.port() + "/  (game)  /board.html  (leaderboard)");
        System.out.println("Scores file: " + data.toAbsolutePath());
    }

    private static String arg(String[] args, String name, String def) {
        for (int i = 0; i < args.length - 1; i++) {
            if (args[i].equals(name)) {
                return args[i + 1];
            }
        }
        return def;
    }

    public void start(int port) throws IOException {
        server = HttpServer.create(new InetSocketAddress(port), 64);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.createContext("/api/health", this::health);
        server.createContext("/api/scores", this::scores);
        server.createContext("/api/events", this::events);
        server.createContext("/", this::files);
        server.start();
    }

    public int port() {
        return server.getAddress().getPort();
    }

    public void stop() {
        server.stop(0);
    }

    private void health(HttpExchange ex) throws IOException {
        try (ex) {
            send(ex, 200, "{\"ok\":true,\"name\":\"skyflick-relay\",\"scores\":" + book.size() + "}");
        }
    }

    private void scores(HttpExchange ex) throws IOException {
        try (ex) {
            Map<String, String> q = query(ex);
            String day = q.getOrDefault("day", LocalDate.now().toString());
            switch (ex.getRequestMethod()) {
                case "GET" -> {
                    int limit = Math.max(1, Math.min(500, parseInt(q.get("limit"), 50)));
                    send(ex, 200, array(book.top(day, limit)));
                }
                case "POST" -> {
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
                    boolean added = book.add(s);
                    send(ex, added ? 201 : 200, "{\"ok\":true,\"added\":" + added + ",\"rank\":" + book.rankOf(s) + "}");
                }
                case "DELETE" -> {
                    String given = ex.getRequestHeaders().getFirst("X-Staff-Key");
                    if (staffKey.isEmpty() || !staffKey.equals(given)) {
                        send(ex, 403, "{\"ok\":false,\"error\":\"staff key required\"}");
                        return;
                    }
                    send(ex, 200, "{\"ok\":true,\"removed\":" + book.clearDay(day) + "}");
                }
                case "OPTIONS" -> send(ex, 204, "");
                default -> send(ex, 405, "{\"ok\":false}");
            }
        }
    }

    private void events(HttpExchange ex) throws IOException {
        Headers h = ex.getResponseHeaders();
        h.set("Content-Type", "text/event-stream");
        h.set("Cache-Control", "no-cache");
        h.set("Access-Control-Allow-Origin", "*");
        ex.sendResponseHeaders(200, 0);
        BlockingQueue<String> queue = new LinkedBlockingQueue<>(256);
        Consumer<Score> listener = s -> {
            if (!queue.offer(s.toJson())) {
                dropped.incrementAndGet(); // a stalled screen skips frames; it reloads the full board on reconnect
            }
        };
        book.onAdd(listener);
        try (OutputStream out = ex.getResponseBody()) {
            out.write("retry: 2000\n\n".getBytes(StandardCharsets.UTF_8));
            out.flush();
            while (!Thread.currentThread().isInterrupted()) {
                String next = queue.poll(15, TimeUnit.SECONDS);
                String frame = next == null ? ": ping\n\n" : "event: score\ndata: " + next + "\n\n";
                out.write(frame.getBytes(StandardCharsets.UTF_8));
                out.flush();
            }
        } catch (IOException | InterruptedException closed) {
            // screen closed or relay stopping
        } finally {
            book.removeListener(listener);
            ex.close();
        }
    }

    private void files(HttpExchange ex) throws IOException {
        try (ex) {
            String raw = URLDecoder.decode(ex.getRequestURI().getPath(), StandardCharsets.UTF_8);
            if (raw.endsWith("/")) {
                raw += "index.html";
            }
            Path p = webRoot.resolve(raw.substring(1)).normalize();
            if (!p.startsWith(webRoot) || !Files.isRegularFile(p) || p.startsWith(webRoot.resolve("server"))) {
                send(ex, 404, "{\"ok\":false,\"error\":\"not found\"}");
                return;
            }
            String name = p.getFileName().toString();
            String ext = name.contains(".") ? name.substring(name.lastIndexOf('.') + 1) : "";
            byte[] bytes = Files.readAllBytes(p);
            ex.getResponseHeaders().set("Content-Type", TYPES.getOrDefault(ext, "application/octet-stream"));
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

    private static void send(HttpExchange ex, int code, String body) throws IOException {
        byte[] b = body.getBytes(StandardCharsets.UTF_8);
        Headers h = ex.getResponseHeaders();
        if (!h.containsKey("Content-Type")) {
            h.set("Content-Type", "application/json; charset=utf-8");
        }
        h.set("Access-Control-Allow-Origin", "*");
        h.set("Access-Control-Allow-Headers", "Content-Type, X-Staff-Key");
        h.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
        if (code == 204) {
            ex.sendResponseHeaders(204, -1);
            return;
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
}
