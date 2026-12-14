package dev.ghostrise.relay;

import java.util.Set;

/**
 * Initials filter. Three characters go on a public screen, so the usual three-letter trouble is
 * stored as "???". The same list lives in js/rules.js; test/rules.test.mjs keeps the two identical.
 */
public final class Names {
    public static final String ANON = "???";

    static final Set<String> BLOCKED = Set.of(
            "ASS", "BCH", "CNT", "COC", "COK", "CUK", "CUM", "DCK", "DIC", "DIK", "DTF", "DYK", "FAG", "FAP", "FCK", "FGT",
            "FKU", "FUC", "FUK", "FUQ", "FUX", "GOK", "GUK", "HOE", "HOR", "JAP", "JIZ", "KIK", "KKK", "KNT", "KYK", "KYS",
            "NAZ", "NGA", "NGR", "NIG", "NZI", "PDO", "PIS", "PNS", "PRN", "RPE", "SEX", "SHT", "SLT", "SPC", "SPK", "SUC",
            "SUK", "TIT", "TWT", "VAG", "VAJ", "WNK", "WOP", "WTF");

    private Names() {
    }

    /** Upper case, letters and digits only, at most three. Nothing left, or a blocked word: "???". */
    public static String clean(String raw) {
        StringBuilder b = new StringBuilder(3);
        for (int i = 0; raw != null && i < raw.length() && b.length() < 3; i++) {
            char c = Character.toUpperCase(raw.charAt(i));
            if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) {
                b.append(c);
            }
        }
        if (b.isEmpty()) {
            return ANON;
        }
        String name = b.toString();
        return BLOCKED.contains(canon(name)) ? ANON : name;
    }

    /** "A55" reads as "ASS" on a big screen, so digits are compared as the letters they look like. */
    static String canon(String name) {
        StringBuilder b = new StringBuilder(name.length());
        for (int i = 0; i < name.length(); i++) {
            char c = name.charAt(i);
            b.append(switch (c) {
                case '0' -> 'O';
                case '1' -> 'I';
                case '3' -> 'E';
                case '4' -> 'A';
                case '5' -> 'S';
                case '7' -> 'T';
                case '8' -> 'B';
                default -> c;
            });
        }
        return b.toString();
    }
}
