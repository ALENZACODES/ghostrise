package dev.ghostrise.relay;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.function.BooleanSupplier;

/**
 * Plain-Java test runner (no test framework needed, so it runs on any JDK 21).
 * Covers parsing, validation, the name filter, ranking, persistence, the HTTP API, which files are
 * served, live events, the station and staff keys, shutdown and a load burst.
 */
public final class RelayTest {
    private static final String DAY = "2027-01-12";
    private static int passed;
    private static int failed;

    public static void main(String[] args) throws Exception {
        Path dir = Files.createTempDirectory("ghostrise-test");
        Files.writeString(dir.resolve("index.html"), "<!doctype html><html><head><title>t</title></head><body><h1>ok</h1></body></html>");
        Files.createDirectories(dir.resolve("js"));
        Files.writeString(dir.resolve("js/game.js"), "// game");
        // things that sit next to the game in the repo and must never be served
        Files.createDirectories(dir.resolve(".idea"));
        Files.writeString(dir.resolve(".idea/misc.xml"), "<project/>");
        Files.writeString(dir.resolve("qodana.yaml"), "version: 1");
        Files.writeString(dir.resolve("README.md"), "# readme");
        Files.createDirectories(dir.resolve("server"));
        Files.writeString(dir.resolve("server/ghostrise-scores.jsonl"), "{}");
        Files.writeString(dir.resolve("js/.hidden"), "secret");

        jsonRoundTrip();
        validation();
        contextsAndPace();
        names();
        ranking();
        contextualRanking();
        persistence(dir);
        if (List.of(args).contains("--no-server")) {
            JournalTest.runFiles(dir);
        } else {
            JournalTest.run(dir);
            http(dir);
            contextHttp(dir);
            stationKey(dir);
            screensAndShutdown(dir);
        }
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

    static boolean waitFor(BooleanSupplier done, long ms) throws InterruptedException {
        long end = System.nanoTime() + ms * 1_000_000;
        while (!done.getAsBoolean()) {
            if (System.nanoTime() > end) {
                return false;
            }
            Thread.sleep(10);
        }
        return true;
    }

    static String entry(String id, String name, int score, long ts) {
        return "{\"id\":\"" + id + "\",\"day\":\"" + DAY + "\",\"name\":\"" + name + "\",\"ts\":" + ts
                + ",\"score\":" + score + ",\"acc\":88,\"rt\":412,\"bestRt\":250,\"combo\":17,\"storms\":1}";
    }

    static Score score(String id, String name, int score, long ts) {
        return Score.fromMap(Json.parseObject(entry(id, name, score, ts)));
    }

    static Score contextualScore(String id, int value, String sky, String rules, String pace) {
        Map<String, Object> fields = Json.parseObject(entry(id, "TST", value, 1));
        fields.put("sky", sky);
        fields.put("rules", rules);
        fields.put("pace", pace);
        return Score.fromMap(fields);
    }

    static String pace(int score) {
        return "0.".repeat(14) + Integer.toString(score, 36);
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
        check("valid score accepted", score("abcd1", "jhk", 1200, 1).name().equals("JHK"));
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

    static void names() {
        check("ordinary initials pass the name filter", Names.clean("jhk").equals("JHK") && Names.clean("A1").equals("A1") && Names.clean("x-y z!").equals("XYZ"));
        check("a blocked word is stored as ???", score("name1", "ASS", 10, 1).name().equals("???") && Names.clean("kkk").equals("???"));
        check("digits that read as letters are caught too", Names.clean("A55").equals("???") && Names.clean("5EX").equals("???"));
        check("nothing usable becomes ???", Names.clean("").equals("???") && Names.clean("?!").equals("???") && Names.clean(null).equals("???"));
    }

    static void contextsAndPace() {
        String recorded = "jg.".repeat(13) + "b4.dw"; // 700, then 400 and 500 after a storm
        Score contextual = contextualScore("sky001", 500, "BOOTH-A", "sky-v2", recorded);
        Score roundTrip = Score.fromMap(Json.parseObject(contextual.toJson()));
        check("a score round trip keeps its sky, rules and all fifteen pace samples",
                contextual.equals(roundTrip) && contextual.sky().equals("BOOTH-A")
                        && contextual.rules().equals("sky-v2") && contextual.pace().equals(recorded));
        Score legacy = score("old001", "OLD", 500, 1);
        check("legacy records keep no invented sky, rules or recorded pace",
                legacy.sky().isEmpty() && legacy.rules().isEmpty() && legacy.pace().isEmpty()
                        && !legacy.toMap().containsKey("sky") && !legacy.toMap().containsKey("rules"));
        String[] badPaces = {"", "nope", pace(499), "0.".repeat(13) + "dw", "0.".repeat(15) + "dw",
                Integer.toString(1_000_001, 36) + "." + "0.".repeat(13) + "dw"};
        int discarded = 0;
        for (String bad : badPaces) {
            Score cleaned = contextualScore("badpace", 500, "BOOTH-A", "sky-v2", bad);
            if (cleaned.score() == 500 && cleaned.pace().isEmpty() && !cleaned.toMap().containsKey("pace")) {
                discarded++;
            }
        }
        check("bad optional pace is discarded without losing a valid score (" + discarded + "/" + badPaces.length + ")",
                discarded == badPaces.length);
        Map<String, Object> wrongType = Json.parseObject(entry("pacebool", "TST", 500, 1));
        wrongType.put("pace", true);
        check("non-text pace is ignored by the flat score parser", Score.fromMap(wrongType).pace().isEmpty());
        List<Map<String, Object>> invalid = List.of(
                Map.of("sky", "BOOTH-A"), Map.of("rules", "sky-v2"),
                Map.of("sky", "", "rules", "sky-v2"), Map.of("sky", "BOOTH-A", "rules", ""),
                Map.of("sky", "=SUM(1,2)", "rules", "sky-v2"), Map.of("sky", "BOOTH-A", "rules", 2.0));
        int rejected = 0;
        for (Map<String, Object> fields : invalid) {
            Map<String, Object> candidate = Json.parseObject(entry("badsky1", "TST", 500, 1));
            candidate.putAll(fields);
            try {
                Score.fromMap(candidate);
            } catch (IllegalArgumentException expected) {
                rejected++;
            }
        }
        check("partial and malformed context is rejected, not relabelled (" + rejected + "/" + invalid.size() + ")",
                rejected == invalid.size());
    }

    static void ranking() throws Exception {
        try (ScoreBook b = new ScoreBook(null)) {
            b.add(score("aaaa1", "AAA", 500, 1));
            b.add(score("aaaa2", "BBB", 900, 2));
            b.add(score("aaaa3", "CCC", 900, 3));
            check("higher score ranks first, earlier time breaks ties",
                    b.top(DAY, 3).stream().map(Score::name).toList().equals(List.of("BBB", "CCC", "AAA")));
            check("duplicate id ignored (safe client retries)", !b.add(score("aaaa1", "AAA", 500, 1)) && b.size() == 3);
            check("duplicate id with changed fields keeps the stored score and rank",
                    !b.add(score("aaaa2", "NEW", 1, 99)) && b.rankOf(score("aaaa2", "NEW", 1, 99)) == 1
                            && b.top(DAY, 1).getFirst().name().equals("BBB"));
            check("remove takes exactly one score off", b.remove("aaaa2") && !b.remove("aaaa2") && b.size() == 2
                    && b.top(DAY, 3).stream().map(Score::name).toList().equals(List.of("CCC", "AAA")));
            b.add(score("tie02", "TWO", 1000, 4));
            b.add(score("tie01", "ONE", 1000, 4));
            check("score and time ties use the same id order at every station",
                    b.top(DAY, 2).stream().map(Score::id).toList().equals(List.of("tie01", "tie02")));
        }
    }

    static void contextualRanking() throws Exception {
        try (ScoreBook book = new ScoreBook(null)) {
            Score first = contextualScore("group01", 100, "BOOTH-A", "sky-v2", pace(100));
            Score second = contextualScore("group02", 200, "BOOTH-A", "sky-v2", pace(200));
            Score otherSky = contextualScore("group03", 9000, "BOOTH-B", "sky-v2", pace(9000));
            Score otherRules = contextualScore("group04", 8000, "BOOTH-A", "sky-v1", pace(8000));
            Score legacy = score("group05", "OLD", 10000, 1);
            for (Score entry : List.of(first, second, otherSky, otherRules, legacy)) {
                book.add(entry);
            }
            check("result ranks compare only the same sky and rules, with legacy ranked separately",
                    book.rankOf(first) == 2 && book.rankOf(second) == 1 && book.rankOf(otherSky) == 1
                            && book.rankOf(otherRules) == 1 && book.rankOf(legacy) == 1);
            check("a duplicate with a different context retains the original score's rank",
                    !book.add(contextualScore("group01", 99999, "BOOTH-B", "sky-v1", pace(99999)))
                            && book.rankOf(contextualScore("group01", 99999, "BOOTH-B", "sky-v1", pace(99999))) == 2);
            ScoreBook.Snapshot bounded = book.snapshot(DAY, 1, "BOOTH-A", "sky-v2");
            check("snapshot filtering precedes its limit and count describes the selected sky",
                    bounded.count() == 2 && !bounded.complete() && bounded.scores().size() == 1
                            && bounded.scores().getFirst().id().equals(second.id()));
            ScoreBook.Snapshot complete = book.snapshot(DAY, 2000, "BOOTH-A", "sky-v2");
            check("a complete scoped snapshot preserves pace and excludes legacy and other rules",
                    complete.count() == 2 && complete.complete()
                            && complete.scores().stream().allMatch(s -> s.sky().equals("BOOTH-A")
                            && s.rules().equals("sky-v2") && !s.pace().isEmpty()));
            check("the unfiltered archive still includes all five records", book.snapshot(DAY, 2000).count() == 5);
            boolean rejected = false;
            try {
                book.snapshot(DAY, 2000, "BOOTH-A", null);
            } catch (IllegalArgumentException expected) {
                rejected = true;
            }
            check("an incomplete snapshot filter is refused", rejected);
            book.remove(otherSky.id());
            check("all-day removal history still travels with a scoped snapshot",
                    book.snapshot(DAY, 2000, "BOOTH-A", "sky-v2").removed().contains(otherSky.id()));
        }
    }

    static void persistence(Path dir) throws Exception {
        Path f = dir.resolve("scores.jsonl");
        try (ScoreBook b = new ScoreBook(f)) {
            b.add(score("pppp1", "PPP", 700, 1));
            check("a score is in the file as soon as add() returns", Files.readString(f).contains("pppp1"));
        }
        Files.writeString(f, "this line is damaged\n", StandardOpenOption.APPEND);
        try (ScoreBook b = new ScoreBook(f)) {
            b.add(score("pppp2", "QQQ", 800, 2));
        }
        try (ScoreBook again = new ScoreBook(f)) {
            check("scores survive a restart and damaged lines are skipped", again.size() == 2);
        }
        // a power cut in the middle of a write leaves half a line with no line break after it
        Files.writeString(f, "{\"id\":\"torn1\",\"day\":\"2027-0", StandardOpenOption.APPEND);
        try (ScoreBook b = new ScoreBook(f)) {
            b.add(score("pppp3", "RRR", 900, 3));
        }
        try (ScoreBook again = new ScoreBook(f)) {
            check("a half-written last line does not damage the next score", again.size() == 3 && again.top(DAY, 1).get(0).name().equals("RRR"));
            check("remove survives a restart", again.remove("pppp3") && sizeOnDisk(f) == 2);
            check("clearDay removes only that day", again.clearDay(DAY) == 2 && sizeOnDisk(f) == 0);
        }
    }

    static int sizeOnDisk(Path f) throws Exception {
        try (ScoreBook b = new ScoreBook(f)) {
            return b.size();
        }
    }

    /** An open event stream, read on its own thread. */
    static final class Stream {
        final List<String> lines = new CopyOnWriteArrayList<>();

        Stream(HttpClient c, String base) {
            Thread.ofVirtual().start(() -> {
                try {
                    var r = c.send(HttpRequest.newBuilder(URI.create(base + "/api/events")).build(), HttpResponse.BodyHandlers.ofInputStream());
                    try (BufferedReader rd = new BufferedReader(new InputStreamReader(r.body(), StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = rd.readLine()) != null) {
                            lines.add(line);
                        }
                    }
                } catch (Exception closed) {
                    // the relay stopped or the test is over
                }
            });
        }

        boolean saw(String event, String text, long ms) throws InterruptedException {
            return waitFor(() -> {
                for (int i = 0; i + 1 < lines.size(); i++) {
                    if (lines.get(i).equals("event: " + event) && lines.get(i + 1).contains(text)) {
                        return true;
                    }
                }
                return false;
            }, ms);
        }
    }

    static HttpResponse<String> send(HttpClient c, HttpRequest.Builder b) throws Exception {
        return c.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }

    static HttpRequest.Builder post(String base, String body) {
        return HttpRequest.newBuilder(URI.create(base + "/api/scores")).POST(HttpRequest.BodyPublishers.ofString(body));
    }

    static String get(HttpClient c, String url) throws Exception {
        return send(c, HttpRequest.newBuilder(URI.create(url))).body();
    }

    static int status(HttpClient c, String url) throws Exception {
        return send(c, HttpRequest.newBuilder(URI.create(url))).statusCode();
    }

    static void http(Path dir) throws Exception {
        ScoreBook book = new ScoreBook(dir.resolve("http.jsonl"));
        Relay relay = new Relay(book, dir, "staff123");
        relay.start(0);
        String base = "http://127.0.0.1:" + relay.port();
        HttpClient c = HttpClient.newHttpClient();
        try {
            check("health endpoint", get(c, base + "/api/health").contains("skyflick-relay"));
            HttpResponse<String> home = send(c, HttpRequest.newBuilder(URI.create(base + "/")));
            check("serves the game and marks the page as relay-served", home.body().contains("ok") && home.body().contains(Relay.MARKER));
            check("serves game scripts with the right type", send(c, HttpRequest.newBuilder(URI.create(base + "/js/game.js")))
                    .headers().firstValue("Content-Type").orElse("").startsWith("text/javascript"));
            check("omits cross-origin response headers", home.headers().firstValue("Access-Control-Allow-Origin").isEmpty()
                    && send(c, HttpRequest.newBuilder(URI.create(base + "/api/health"))).headers().firstValue("Access-Control-Allow-Origin").isEmpty());
            check("blocks path traversal", status(c, base + "/..%2f..%2fetc%2fpasswd") == 404);
            int[] hidden = {status(c, base + "/.idea/misc.xml"), status(c, base + "/qodana.yaml"), status(c, base + "/README.md"),
                    status(c, base + "/server/ghostrise-scores.jsonl"), status(c, base + "/js/.hidden"), status(c, base + "/js/")};
            check("serves nothing but the game's own files", java.util.Arrays.stream(hidden).allMatch(s -> s == 404));
            check("a malformed path gets an answer, not a dropped connection", status(c, base + "/%00") == 400);

            Stream tv = new Stream(c, base);
            check("health counts open leaderboard screens", waitFor(() -> relay.screens() == 1, 2000) && get(c, base + "/api/health").contains("\"screens\":1"));
            HttpResponse<String> post = send(c, post(base, entry("http1", "SKY", 4321, 10)));
            check("POST score returns 201 and rank 1", post.statusCode() == 201 && post.body().contains("\"rank\":1"));
            check("leaderboard screen receives the score live", tv.saw("score", "SKY", 3000));
            check("bad POST rejected with 400", send(c, post(base, "{\"id\":\"x\"}")).statusCode() == 400);
            check("oversized POST rejected with 413", send(c, post(base, "{\"a\":\"" + "x".repeat(10000) + "\"}")).statusCode() == 413);
            check("GET today's board by day", get(c, base + "/api/scores?day=" + DAY).contains("4321"));
            HttpResponse<String> rude = send(c, post(base, entry("http2", "ASS", 999, 11)));
            check("a blocked name reaches the board as ???", rude.statusCode() == 201 && get(c, base + "/api/scores?day=" + DAY).contains("\"name\":\"???\"")
                    && !get(c, base + "/api/scores?day=" + DAY).contains("ASS"));

            HttpRequest.Builder one = HttpRequest.newBuilder(URI.create(base + "/api/scores?id=http2")).DELETE();
            check("removing a score needs the staff key", send(c, one).statusCode() == 403 && book.size() == 2);
            HttpResponse<String> gone = send(c, one.header("X-Staff-Key", "staff123"));
            check("staff can remove one score", gone.statusCode() == 200 && gone.body().contains("\"removed\":1") && book.size() == 1
                    && get(c, base + "/api/scores?day=" + DAY).contains("SKY"));
            check("leaderboard screens are told about the removal", tv.saw("remove", "http2", 3000));
            check("reset needs the staff key", send(c, HttpRequest.newBuilder(URI.create(base + "/api/scores?day=" + DAY)).DELETE()).statusCode() == 403);

            // a stalled screen: its queue is full, so the next event is counted as dropped, not lost silently
            BlockingQueue<String> stalled = new LinkedBlockingQueue<>(1);
            relay.addScreen(stalled);
            relay.broadcast("score", "{}");
            relay.broadcast("score", "{}");
            check("events a stalled screen missed are counted in /api/health", relay.dropped() == 1 && get(c, base + "/api/health").contains("\"dropped\":1"));

            // load burst: 8 stations posting 500 scores in parallel
            long t0 = System.nanoTime();
            try (ExecutorService pool = Executors.newFixedThreadPool(8)) {
                for (int i = 0; i < 500; i++) {
                    final int n = i;
                    pool.submit(() -> c.send(post(base, entry("load" + n, "LD" + (n % 10), n * 7, 100 + n)).build(), HttpResponse.BodyHandlers.discarding()));
                }
            }
            long ms = (System.nanoTime() - t0) / 1_000_000;
            check("500 parallel score posts all stored (" + ms + " ms)", book.day(DAY).size() == 501);
            HttpResponse<String> full = send(c, HttpRequest.newBuilder(URI.create(base + "/api/scores?sync=1&limit=2000&day=" + DAY)));
            check("a 501-score day syncs completely instead of stopping at 500",
                    full.statusCode() == 200 && full.body().contains("\"count\":501") && full.body().contains("\"complete\":true")
                            && full.headers().firstValue("X-Score-Count").orElse("").equals("501"));
            HttpResponse<String> del = send(c, HttpRequest.newBuilder(URI.create(base + "/api/scores?day=" + DAY)).header("X-Staff-Key", "staff123").DELETE());
            check("staff reset clears the day", del.statusCode() == 200 && book.day(DAY).isEmpty());
            HttpRequest.Builder board = HttpRequest.newBuilder(URI.create(base + "/api/scores?day=" + DAY));
            check("after a reset the relay tells stations the day was cleared, and only that day",
                    send(c, board).headers().firstValue("X-Cleared-At").isPresent()
                            && send(c, HttpRequest.newBuilder(URI.create(base + "/api/scores?day=2027-01-13"))).headers().firstValue("X-Cleared-At").isEmpty());
            check("leaderboard screens are told about the reset", tv.saw("reset", DAY, 3000));
            check("reset events carry the persisted cutoff", tv.saw("reset", "\"clearedAt\":", 3000));
        } finally {
            relay.stop();
            c.shutdownNow();
            c.close();
            book.close();
        }
    }

    static void contextHttp(Path dir) throws Exception {
        ScoreBook book = new ScoreBook(null);
        Relay relay = new Relay(book, dir, "staff123");
        relay.start(0);
        String base = "http://127.0.0.1:" + relay.port();
        HttpClient client = HttpClient.newHttpClient();
        try {
            Stream screen = new Stream(client, base);
            check("context test screen connects", waitFor(() -> relay.screens() == 1, 2000));
            Score first = contextualScore("netctx1", 500, "BOOTH-A", "sky-v2", pace(500));
            Score second = contextualScore("netctx2", 9000, "BOOTH-B", "sky-v2", pace(9000));
            HttpResponse<String> accepted = send(client, post(base, first.toJson()));
            HttpResponse<String> other = send(client, post(base, second.toJson()));
            check("HTTP result ranks stay local to each sky", accepted.statusCode() == 201 && other.statusCode() == 201
                    && accepted.body().contains("\"rank\":1") && other.body().contains("\"rank\":1"));
            check("live score events carry the recorded ghost and its context",
                    screen.saw("score", "\"pace\":\"" + first.pace() + "\"", 3000)
                            && screen.saw("score", "\"rules\":\"sky-v2\"", 3000));
            String query = base + "/api/scores?day=" + DAY + "&sync=1&sky=BOOTH-A&rules=sky-v2";
            HttpResponse<String> scoped = send(client, HttpRequest.newBuilder(URI.create(query)));
            check("filtered HTTP snapshots contain only that sky with complete metadata and pace",
                    scoped.statusCode() == 200 && scoped.body().contains("\"id\":\"netctx1\"")
                            && !scoped.body().contains("netctx2") && scoped.body().contains("\"pace\":\"" + first.pace() + "\"")
                            && scoped.body().contains("\"count\":1") && scoped.body().contains("\"complete\":true"));
            check("a snapshot with one missing context field is rejected",
                    status(client, base + "/api/scores?day=" + DAY + "&sky=BOOTH-A") == 400
                            && status(client, base + "/api/scores?day=" + DAY + "&rules=sky-v2") == 400);
            check("a filtered deletion cannot silently clear all skies",
                    send(client, HttpRequest.newBuilder(URI.create(query)).header("X-Staff-Key", "staff123").DELETE()).statusCode() == 400
                            && book.size() == 2);
            HttpResponse<String> reset = send(client, HttpRequest.newBuilder(URI.create(base + "/api/scores?day=" + DAY))
                    .header("X-Staff-Key", "staff123").DELETE());
            check("an explicit day reset still clears every sky", reset.statusCode() == 200 && book.size() == 0);
        } finally {
            relay.stop();
            client.shutdownNow();
            client.close();
            book.close();
        }
    }

    static void stationKey(Path dir) throws Exception {
        ScoreBook book = new ScoreBook(null);
        Relay relay = new Relay(book, dir, "staff123", "stn-7");
        relay.start(0);
        String base = "http://127.0.0.1:" + relay.port();
        HttpClient c = HttpClient.newHttpClient();
        try {
            check("with a station key set, a score without it is refused", send(c, post(base, entry("key01", "AAA", 100, 1))).statusCode() == 401
                    && send(c, post(base, entry("key01", "AAA", 100, 1)).header("X-Station-Key", "wrong")).statusCode() == 401 && book.size() == 0);
            check("a station with the key posts as usual", send(c, post(base, entry("key01", "AAA", 100, 1)).header("X-Station-Key", "stn-7")).statusCode() == 201);
            check("the board can still be read without the key", get(c, base + "/api/scores?day=" + DAY).contains("key01") && get(c, base + "/api/health").contains("\"key\":true"));
            check("the start-up text gives staff the station link with the key", relay.banner(Path.of("scores.jsonl"), List.of("192.168.1.23"))
                    .contains("http://192.168.1.23:" + relay.port() + "/?booth&key=stn-7"));
        } finally {
            relay.stop();
            c.shutdownNow();
            c.close();
            book.close();
        }
    }

    static void screensAndShutdown(Path dir) throws Exception {
        ScoreBook book = new ScoreBook(null);
        Relay relay = new Relay(book, dir, "");
        relay.start(0);
        String base = "http://127.0.0.1:" + relay.port();
        HttpClient c = HttpClient.newHttpClient();
        try {
            new Stream(c, base);
            new Stream(c, base);
            boolean open = waitFor(() -> relay.screens() == 2, 2000);
            long t0 = System.nanoTime();
            relay.stop();
            boolean ended = waitFor(() -> relay.screens() == 0, 1000);
            long ms = (System.nanoTime() - t0) / 1_000_000;
            check("stop() ends open event streams at once (" + ms + " ms)", open && ended);
        } finally {
            c.shutdownNow();
            c.close();
            book.close();
        }
    }
}

