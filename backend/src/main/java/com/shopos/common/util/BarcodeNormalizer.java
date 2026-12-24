package com.shopos.common.util;

import java.util.Locale;
import java.util.Optional;

public final class BarcodeNormalizer {
    private BarcodeNormalizer() {}

    public static Optional<String> normalize(String raw) {
        if (raw == null) {
            return Optional.empty();
        }
        String s = raw.replaceAll("\\p{Cntrl}", "").strip();
        if (s.matches("0\\d{12}")) {
            s = s.substring(1);
        }
        if (s.regionMatches(true, 0, "shp-", 0, 4)) {
            s = s.toUpperCase(Locale.ROOT);
        }
        return s.matches("[A-Za-z0-9._-]{4,48}") ? Optional.of(s) : Optional.empty();
    }
}
