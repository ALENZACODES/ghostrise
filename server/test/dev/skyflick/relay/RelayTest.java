package dev.skyflick.relay;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Plain-Java test runner (no test framework needed, so it runs on any JDK 21).
 * Covers parsing, validation, ranking, persistence, the HTTP API, live events and a load burst.
 */
public final class RelayTest {
    private static int passed;
    private static int failed;

    public static void main(String[] args) throws Exception {
        Path dir = Files.createTempDirectory("skyflick-test");
        Files.writeString(dir.resolve("index.html"), "<h1>ok</h1>");
        jsonRoundTrip();
        validation();
        ranking();
        persistence(dir);
        http(dir);
        System.out.println(passed + " passed, " + failed + " failed");
        if (failed > 0) {
            System.exit(1);
        }
    }

    static void check(String name, boolean ok) {
        if (ok) {
            passed++;
            System.out.println("PASS " + name);
        } else {
            failed++;
            System.out.println("FAIL " + name);
        }
    }

    static String entry(String id, String name, int score, long ts) {
        return "{\"id\":\"" + id + "\",\"day\":\"2027-01-12\",\"name\":\"" + name + "\",\"ts\":" + ts
                + ",\"score\":" + score + ",\"acc\":88,\"rt\":412,\"bestRt\":250,\"combo\":17,\"storms\":1}";
    }

    static void jsonRoundTrip() {
        Map<String, Object> m = Json.parseObject("{\"a\":\"x\\\"y\",\"b\":12.5,\"c\":true,\"d\":null,\"e\":\"\\u0041\"}");
        check("json parses strings, numbers, booleans, null, unicode", "x\"y".equals(m.get("a")) && (Double) m.get("b") == 12.5
                && Boolean.TRUE.equals(m.get("c")) && m.containsKey("d") && "A".equals(m.get("e")));
        check("json writes back what it reads", Json.parseObject(Json.write(m)).equals(m));
        boolean threw = false;
        try {
            Json.parseObject("{\"a\":1} junk");
        } catch (IllegalArgumentException e) {
            threw = true;
        }
        check("json rejects trailing junk", threw);
    }

    static void validation() {
        check("valid score accepted", Score.fromMap(Json.parseObject(entry("abcd1", "jhk", 1200, 1))).name().equals("JHK"));
        String[] bad = {
                entry("abcd1", "TOOLONG", 1, 1),
                entry("AB", "ABC", 1, 1),
                entry("abcd1", "ABC", -5, 1),
                entry("abcd1", "ABC", 2_000_000, 1),
                entry("abcd1", "<b>", 1, 1),
                "{\"id\":\"abcd1\",\"day\":\"tomorrow\",\"name\":\"ABC\",\"score\":1}"
        };
        int rejected = 0;
        for (String b : bad) {
            try {
                Score.fromMap(Json.parseObject(b));
            } catch (IllegalArgumentException e) {
                rejected++;
            }
        }
        check("bad names, ids, days and scores rejected (" + rejected + "/" + bad.length + ")", rejected == bad.length);
    }

    static void ranking() throws Exception {
        ScoreBook b = new ScoreBook(null);
        b.add(Score.fromMap(Json.parseObject(entry("aaaa1", "AAA", 500, 1))));
        b.add(Score.fromMap(Json.parseObject(entry("aaaa2", "BBB", 900, 2))));
        b.add(Score.fromMap(Json.parseObject(entry("aaaa3", "CCC", 900, 3))));
        check("higher score ranks first, earlier time breaks ties",
                b.top("2027-01-12", 3).stream().map(Score::name).toList().equals(java.util.List.of("BBB", "CCC", "AAA")));
        check("duplicate id ignored (safe client retries)", !b.add(Score.fromMap(Json.parseObject(entry("aaaa1", "AAA", 500, 1)))) && b.size() == 3);
    }

    static void persistence(Path dir) throws Exception {
        Path f = dir.resolve("scores.jsonl");
        ScoreBook b = new ScoreBook(f);
        b.add(Score.fromMap(Json.parseObject(entry("pppp1", "PPP", 700, 1))));
        Files.writeString(f, "this line is damaged\n", java.nio.file.StandardOpenOption.APPEND);
        b = new ScoreBook(f);
        b.add(Score.fromMap(Json.parseObject(entry("pppp2", "QQQ", 800, 2))));
        ScoreBook again = new ScoreBook(f);
        check("scores survive a restart and damaged lines are skipped", again.size() == 2);
        check("clearDay removes only that day", again.clearDay("2027-01-12") == 2 && new ScoreBook(f).size() == 0);
    }

    static void http(Path dir) throws Exception {
        ScoreBook book = new ScoreBook(dir.resolve("http.jsonl"));
        Relay relay = new Relay(book, dir, "staff123");
        relay.start(0);
        String base = "http://127.0.0.1:" + relay.port();
        HttpClient c = HttpClient.newHttpClient();
        try {
            check("health endpoint", get(c, base + "/api/health").contains("skyflick-relay"));
            check("serves game files", get(c, base + "/").contains("ok"));
            check("blocks path traversal", c.send(HttpRequest.newBuilder(URI.create(base + "/..%2f..%2fetc%2fpasswd")).build(),
                    HttpResponse.BodyHandlers.ofString()).statusCode() == 404);

            CountDownLatch got = new CountDownLatch(1);
            AtomicReference<String> seen = new AtomicReference<>("");
            Thread sse = Thread.ofVirtual().start(() -> {
                try {
                    var r = c.send(HttpRequest.newBuilder(URI.create(base + "/api/events")).build(), HttpResponse.BodyHandlers.ofInputStream());
                    try (BufferedReader rd = new BufferedReader(new InputStreamReader(r.body(), StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = rd.readLine()) != null) {
                            if (line.startsWith("data: ")) {
                                seen.set(line);
                                got.countDown();
                                return;
                            }
                        }
                    }
                } catch (Exception ignored) {
                    // test thread ends
                }
            });
            Thread.sleep(300);
            HttpResponse<String> post = c.send(HttpRequest.newBuilder(URI.create(base + "/api/scores"))
                    .POST(HttpRequest.BodyPublishers.ofString(entry("http1", "SKY", 4321, 10))).build(), HttpResponse.BodyHandlers.ofString());
            check("POST score returns 201 and rank 1", post.statusCode() == 201 && post.body().contains("\"rank\":1"));
            check("leaderboard screen receives the score live", got.await(3, TimeUnit.SECONDS) && seen.get().contains("SKY"));
            sse.interrupt();
            HttpResponse<String> bad = c.send(HttpRequest.newBuilder(URI.create(base + "/api/scores"))
                    .POST(HttpRequest.BodyPublishers.ofString("{\"id\":\"x\"}")).build(), HttpResponse.BodyHandlers.ofString());
            check("bad POST rejected with 400", bad.statusCode() == 400);
            HttpResponse<String> big = c.send(HttpRequest.newBuilder(URI.create(base + "/api/scores"))
                    .POST(HttpRequest.BodyPublishers.ofString("{\"a\":\"" + "x".repeat(10000) + "\"}")).build(), HttpResponse.BodyHandlers.ofString());
            check("oversized POST rejected with 413", big.statusCode() == 413);
            check("GET today's board by day", get(c, base + "/api/scores?day=2027-01-12").contains("4321"));
            HttpResponse<String> noKey = c.send(HttpRequest.newBuilder(URI.create(base + "/api/scores?day=2027-01-12")).DELETE().build(), HttpResponse.BodyHandlers.ofString());
            check("reset needs the staff key", noKey.statusCode() == 403);

            // load burst: 8 stations posting 500 scores in parallel
            long t0 = System.nanoTime();
            try (ExecutorService pool = Executors.newFixedThreadPool(8)) {
                for (int i = 0; i < 500; i++) {
                    final int n = i;
                    pool.submit(() -> c.send(HttpRequest.newBuilder(URI.create(base + "/api/scores"))
                            .POST(HttpRequest.BodyPublishers.ofString(entry("load" + n, "LD" + (n % 10), n * 7, 100 + n))).build(), HttpResponse.BodyHandlers.discarding()));
                }
            }
            long ms = (System.nanoTime() - t0) / 1_000_000;
            check("500 parallel score posts all stored (" + ms + " ms)", book.day("2027-01-12").size() == 501);
            HttpResponse<String> del = c.send(HttpRequest.newBuilder(URI.create(base + "/api/scores?day=2027-01-12")).header("X-Staff-Key", "staff123").DELETE().build(), HttpResponse.BodyHandlers.ofString());
            check("staff reset clears the day", del.statusCode() == 200 && book.day("2027-01-12").isEmpty());
        } finally {
            relay.stop();
        }
    }

    static String get(HttpClient c, String url) throws Exception {
        return c.send(HttpRequest.newBuilder(URI.create(url)).build(), HttpResponse.BodyHandlers.ofString()).body();
    }
}
