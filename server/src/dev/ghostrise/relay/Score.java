package dev.ghostrise.relay;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * One finished flight. Every field is range-checked on the way in and the initials go through the
 * name filter, so a broken or hostile client cannot push nonsense onto the booth screen. Range
 * checks do not prove a score was earned: on an open network, set a station key (see Relay).
 */
public record Score(String id, String day, String name, long ts, int score, int acc, int rt, int bestRt, int combo,
                    int storms, String sky, String rules, String pace) {

    private static final Pattern ID = Pattern.compile("[a-z0-9]{4,24}");
    private static final Pattern DAY = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    private static final Pattern NAME = Pattern.compile("[A-Z0-9?]{1,3}");
    private static final Pattern SKY = Pattern.compile("[A-Z0-9-]{1,16}");
    private static final Pattern RULES = Pattern.compile("[a-z0-9][a-z0-9.-]{0,23}");
    private static final Pattern PACE = Pattern.compile("[0-9a-z]{1,4}(\\.[0-9a-z]{1,4}){14}");
    static final int MAX_SCORE = 1_000_000;

    /** Older journals have no context or recorded pace. Keep them as an unlabelled archive. */
    public Score(String id, String day, String name, long ts, int score, int acc, int rt, int bestRt, int combo,
                 int storms) {
        this(id, day, name, ts, score, acc, rt, bestRt, combo, storms, "", "", "");
    }

    public static Score fromMap(Map<String, Object> m) {
        String id = str(m, "id");
        String day = str(m, "day");
        String name = str(m, "name").toUpperCase();
        if (!ID.matcher(id).matches()) {
            throw new IllegalArgumentException("bad id");
        }
        if (!DAY.matcher(day).matches()) {
            throw new IllegalArgumentException("bad day");
        }
        if (!NAME.matcher(name).matches()) {
            throw new IllegalArgumentException("bad name");
        }
        String sky = "", rules = "";
        if (m.containsKey("sky") || m.containsKey("rules")) {
            sky = str(m, "sky");
            rules = str(m, "rules");
            checkContext(sky, rules);
        }
        int score = (int) num(m, "score", 0, MAX_SCORE);
        return new Score(id, day, Names.clean(name),
                (long) num(m, "ts", 0, Long.MAX_VALUE),
                score,
                (int) num(m, "acc", 0, 100),
                (int) num(m, "rt", 0, 60_000),
                (int) num(m, "bestRt", 0, 60_000),
                (int) num(m, "combo", 0, 10_000),
                (int) num(m, "storms", 0, 10_000), sky, rules, pace(m.get("pace"), score));
    }

    /** Both filters are required together. A missing pair means an unfiltered archive request. */
    static void checkContext(String sky, String rules) {
        if (sky == null && rules == null) {
            return;
        }
        if (sky == null || rules == null || !SKY.matcher(sky).matches() || !RULES.matcher(rules).matches()) {
            throw new IllegalArgumentException("bad sky or rules");
        }
    }

    boolean matches(String sky, String rules) {
        return sky == null && rules == null || this.sky.equals(sky) && this.rules.equals(rules);
    }

    // Optional pace is useful only if all fifteen samples fit the score bounds and end on this
    // entry's score. A malformed pace is discarded without throwing away the finished score.
    private static String pace(Object raw, int score) {
        if (!(raw instanceof String text) || !PACE.matcher(text).matches()) {
            return "";
        }
        String[] samples = text.split("\\.");
        for (String sample : samples) {
            if (Integer.parseInt(sample, 36) > MAX_SCORE) {
                return "";
            }
        }
        return Integer.parseInt(samples[samples.length - 1], 36) == score ? text : "";
    }

    private static String str(Map<String, Object> m, String k) {
        Object v = m.get(k);
        if (!(v instanceof String s)) {
            throw new IllegalArgumentException("missing " + k);
        }
        return s;
    }

    private static double num(Map<String, Object> m, String k, double min, double max) {
        Object v = m.get(k);
        if (v == null) {
            return min;
        }
        if (!(v instanceof Double d) || d.isNaN() || d < min || d > max) {
            throw new IllegalArgumentException("bad " + k);
        }
        return Math.floor(d);
    }

    public Map<String, Object> toMap() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("day", day);
        m.put("name", name);
        m.put("ts", ts);
        m.put("score", score);
        m.put("acc", acc);
        m.put("rt", rt);
        m.put("bestRt", bestRt);
        m.put("combo", combo);
        m.put("storms", storms);
        if (!sky.isEmpty()) {
            m.put("sky", sky);
            m.put("rules", rules);
        }
        if (!pace.isEmpty()) {
            m.put("pace", pace);
        }
        return m;
    }

    public String toJson() {
        return Json.write(toMap());
    }
}

