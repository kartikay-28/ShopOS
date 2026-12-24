package com.shopos.common.util;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;

public final class CsvWriter {
    private static final String CRLF = "\r\n";

    private CsvWriter() {}

    public static byte[] write(List<String> header, List<List<Object>> rows) {
        var sb = new StringBuilder();
        sb.append('\uFEFF');
        appendRow(sb, header);
        for (List<Object> row : rows) {
            appendRow(sb, row);
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static void appendRow(StringBuilder sb, List<?> cells) {
        for (int i = 0; i < cells.size(); i++) {
            if (i > 0) {
                sb.append(',');
            }
            sb.append(formatCell(cells.get(i)));
        }
        sb.append(CRLF);
    }

    private static String formatCell(Object value) {
        if (value == null) {
            return "";
        }
        String raw;
        if (value instanceof BigDecimal bd) {
            raw = bd.toPlainString();
        } else if (value instanceof Number n) {
            raw = n.toString();
        } else {
            String text = value.toString();
            raw = needsFormulaPrefix(text) ? "'" + text : text;
        }
        return quoteIfNeeded(raw);
    }

    private static boolean needsFormulaPrefix(String text) {
        if (text.isEmpty()) {
            return false;
        }
        char c = text.charAt(0);
        return c == '=' || c == '+' || c == '-' || c == '@' || c == '\t' || c == '\r';
    }

    private static String quoteIfNeeded(String raw) {
        if (raw.indexOf(',') < 0 && raw.indexOf('"') < 0
                && raw.indexOf('\r') < 0 && raw.indexOf('\n') < 0) {
            return raw;
        }
        return '"' + raw.replace("\"", "\"\"") + '"';
    }
}
