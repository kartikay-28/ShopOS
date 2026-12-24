package com.shopos.common.util;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

public final class FinancialYear {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private FinancialYear() {}

    /** 24 Dec 2026 -> "2627". */
    public static String of(Instant instant) {
        LocalDate d = LocalDate.ofInstant(instant, IST);
        int start = d.getMonthValue() >= 4 ? d.getYear() : d.getYear() - 1;
        return "%02d%02d".formatted(start % 100, (start + 1) % 100);
    }
}
