package com.shopos.analytics;

import com.shopos.analytics.dto.Gstr1WarningsResponse;
import com.shopos.analytics.dto.MissingHsn;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.security.TenantContext;
import com.shopos.common.util.CsvWriter;
import com.shopos.common.util.Money;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Gstr1Service {
    public record ExportFile(String filename, byte[] csvBytes) {}

    private record ShopTaxInfo(GstRegistrationType gstRegistrationType, String gstin, String stateCode) {}

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter DATE_FMT =
            DateTimeFormatter.ofPattern("dd-MMM-yyyy", Locale.ENGLISH).withZone(IST);

    private static final List<String> B2B_HEADER = List.of(
            "GSTIN/UIN of Recipient", "Receiver Name", "Invoice Number", "Invoice Date",
            "Invoice Value", "Place Of Supply", "Reverse Charge", "Invoice Type", "Rate",
            "Taxable Value", "CGST Amount", "SGST Amount", "Cess Amount");

    private static final List<String> B2CS_HEADER = List.of(
            "Type", "Place Of Supply", "Rate", "Taxable Value", "CGST Amount", "SGST Amount", "Cess Amount");

    private static final List<String> CDNR_HEADER = List.of(
            "GSTIN/UIN of Recipient", "Receiver Name", "Note Number", "Note Date", "Note Type",
            "Place Of Supply", "Reverse Charge", "Note Supply Type", "Note Value",
            "Original Invoice Number", "Rate", "Taxable Value", "CGST Amount", "SGST Amount", "Cess Amount");

    private static final List<String> HSN_HEADER = List.of(
            "Supply Type", "HSN", "UQC", "Rate", "Total Quantity", "Total Value",
            "Taxable Value", "Integrated Tax Amount", "Central Tax Amount",
            "State/UT Tax Amount", "Cess Amount");

    private static final List<String> DOCS_HEADER = List.of(
            "Nature of Document", "Sr. No. From", "Sr. No. To", "Total Number", "Cancelled");

    private final JdbcClient jdbc;

    public Gstr1Service(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public Gstr1WarningsResponse warnings(String month) {
        UUID shopId = TenantContext.shopId();
        YearMonth ym = parseMonth(month);
        requireRegularShop(shopId);

        OffsetDateTime start = ym.atDay(1).atStartOfDay(IST).toInstant().atOffset(ZoneOffset.UTC);
        OffsetDateTime end = ym.plusMonths(1).atDay(1).atStartOfDay(IST).toInstant().atOffset(ZoneOffset.UTC);

        List<MissingHsn> missing = jdbc.sql("""
                        SELECT ii.product_id, max(ii.product_name_snapshot) AS product_name
                        FROM invoices i
                        JOIN invoice_items ii ON ii.shop_id = i.shop_id AND ii.invoice_id = i.id
                        WHERE i.shop_id = :shopId
                          AND i.created_at >= :start
                          AND i.created_at < :end
                          AND i.gst_registration_type_snapshot = 'REGULAR'
                          AND ii.hsn_code_snapshot IS NULL
                        GROUP BY ii.product_id
                        ORDER BY product_name
                        """)
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query((rs, n) -> new MissingHsn(
                        rs.getObject("product_id", UUID.class),
                        rs.getString("product_name")))
                .list();

        return new Gstr1WarningsResponse(ym.toString(), missing);
    }

    @Transactional(readOnly = true)
    public ExportFile export(String month, Gstr1Section section) {
        UUID shopId = TenantContext.shopId();
        YearMonth ym = parseMonth(month);
        ShopTaxInfo shop = requireRegularShop(shopId);

        OffsetDateTime start = ym.atDay(1).atStartOfDay(IST).toInstant().atOffset(ZoneOffset.UTC);
        OffsetDateTime end = ym.plusMonths(1).atDay(1).atStartOfDay(IST).toInstant().atOffset(ZoneOffset.UTC);

        byte[] csv = switch (section) {
            case B2B -> exportB2b(shopId, shop.stateCode(), start, end);
            case B2CS -> exportB2cs(shopId, shop.stateCode(), start, end);
            case CDNR -> exportCdnr(shopId, shop.stateCode(), start, end);
            case HSN -> exportHsn(shopId, start, end);
            case DOCS -> exportDocs(shopId, start, end);
        };
        String filename = "GSTR1_%s_%s_%s.csv".formatted(shop.gstin(), ym, section.name());
        return new ExportFile(filename, csv);
    }

    private byte[] exportB2b(UUID shopId, String stateCode, OffsetDateTime start, OffsetDateTime end) {
        List<List<Object>> rows = jdbc.sql("""
                        SELECT i.customer_gstin_snapshot, i.customer_name_snapshot, i.invoice_number,
                               i.created_at, i.grand_total, ii.tax_rate,
                               sum(ii.taxable_amount) AS taxable,
                               sum(ii.cgst_amount) AS cgst,
                               sum(ii.sgst_amount) AS sgst
                        FROM invoices i
                        JOIN invoice_items ii ON ii.shop_id = i.shop_id AND ii.invoice_id = i.id
                        WHERE i.shop_id = :shopId
                          AND i.created_at >= :start
                          AND i.created_at < :end
                          AND i.gst_registration_type_snapshot = 'REGULAR'
                          AND i.customer_gstin_snapshot IS NOT NULL
                        GROUP BY i.id, ii.tax_rate
                        ORDER BY i.invoice_number, ii.tax_rate
                        """)
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query((rs, n) -> List.<Object>of(
                        rs.getString("customer_gstin_snapshot"),
                        nonNull(rs.getString("customer_name_snapshot")),
                        rs.getString("invoice_number"),
                        formatDate(rs.getObject("created_at", OffsetDateTime.class).toInstant()),
                        Money.round2(rs.getBigDecimal("grand_total")),
                        stateCode,
                        "N",
                        "Regular B2B",
                        Money.round2(rs.getBigDecimal("tax_rate")),
                        Money.round2(rs.getBigDecimal("taxable")),
                        Money.round2(rs.getBigDecimal("cgst")),
                        Money.round2(rs.getBigDecimal("sgst")),
                        Money.ZERO))
                .list();
        return CsvWriter.write(B2B_HEADER, rows);
    }

    private byte[] exportB2cs(UUID shopId, String stateCode, OffsetDateTime start, OffsetDateTime end) {
        List<List<Object>> rows = jdbc.sql("""
                        SELECT tax_rate, sum(taxable) AS taxable, sum(cgst) AS cgst, sum(sgst) AS sgst
                        FROM (
                          SELECT ii.tax_rate, ii.taxable_amount AS taxable,
                                 ii.cgst_amount AS cgst, ii.sgst_amount AS sgst
                          FROM invoices i
                          JOIN invoice_items ii ON ii.shop_id = i.shop_id AND ii.invoice_id = i.id
                          WHERE i.shop_id = :shopId
                            AND i.created_at >= :start
                            AND i.created_at < :end
                            AND i.gst_registration_type_snapshot = 'REGULAR'
                            AND i.customer_gstin_snapshot IS NULL
                          UNION ALL
                          SELECT ii.tax_rate, -ri.taxable_amount, -ri.cgst_amount, -ri.sgst_amount
                          FROM sales_returns r
                          JOIN sales_return_items ri ON ri.shop_id = r.shop_id AND ri.return_id = r.id
                          JOIN invoice_items ii ON ii.shop_id = ri.shop_id AND ii.id = ri.invoice_item_id
                          JOIN invoices i ON i.shop_id = r.shop_id AND i.id = r.invoice_id
                          WHERE r.shop_id = :shopId
                            AND r.created_at >= :start
                            AND r.created_at < :end
                            AND i.gst_registration_type_snapshot = 'REGULAR'
                            AND i.customer_gstin_snapshot IS NULL
                        ) x
                        GROUP BY tax_rate
                        ORDER BY tax_rate
                        """)
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query((rs, n) -> List.<Object>of(
                        "OE",
                        stateCode,
                        Money.round2(rs.getBigDecimal("tax_rate")),
                        Money.round2(rs.getBigDecimal("taxable")),
                        Money.round2(rs.getBigDecimal("cgst")),
                        Money.round2(rs.getBigDecimal("sgst")),
                        Money.ZERO))
                .list();
        return CsvWriter.write(B2CS_HEADER, rows);
    }

    private byte[] exportCdnr(UUID shopId, String stateCode, OffsetDateTime start, OffsetDateTime end) {
        List<List<Object>> rows = jdbc.sql("""
                        SELECT i.customer_gstin_snapshot, i.customer_name_snapshot, r.return_number,
                               r.created_at, r.refund_total, i.invoice_number, ii.tax_rate,
                               sum(ri.taxable_amount) AS taxable,
                               sum(ri.cgst_amount) AS cgst,
                               sum(ri.sgst_amount) AS sgst
                        FROM sales_returns r
                        JOIN invoices i ON i.shop_id = r.shop_id AND i.id = r.invoice_id
                        JOIN sales_return_items ri ON ri.shop_id = r.shop_id AND ri.return_id = r.id
                        JOIN invoice_items ii ON ii.shop_id = ri.shop_id AND ii.id = ri.invoice_item_id
                        WHERE r.shop_id = :shopId
                          AND r.created_at >= :start
                          AND r.created_at < :end
                          AND i.gst_registration_type_snapshot = 'REGULAR'
                          AND i.customer_gstin_snapshot IS NOT NULL
                        GROUP BY r.id, i.id, ii.tax_rate
                        ORDER BY r.return_number, ii.tax_rate
                        """)
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query((rs, n) -> List.<Object>of(
                        rs.getString("customer_gstin_snapshot"),
                        nonNull(rs.getString("customer_name_snapshot")),
                        rs.getString("return_number"),
                        formatDate(rs.getObject("created_at", OffsetDateTime.class).toInstant()),
                        "C",
                        stateCode,
                        "N",
                        "Regular B2B",
                        Money.round2(rs.getBigDecimal("refund_total")),
                        rs.getString("invoice_number"),
                        Money.round2(rs.getBigDecimal("tax_rate")),
                        Money.round2(rs.getBigDecimal("taxable")),
                        Money.round2(rs.getBigDecimal("cgst")),
                        Money.round2(rs.getBigDecimal("sgst")),
                        Money.ZERO))
                .list();
        return CsvWriter.write(CDNR_HEADER, rows);
    }

    private byte[] exportHsn(UUID shopId, OffsetDateTime start, OffsetDateTime end) {
        List<List<Object>> rows = jdbc.sql("""
                        SELECT supply_type, hsn, uqc, tax_rate, sum(qty) AS quantity,
                               sum(taxable) AS taxable, sum(cgst) AS cgst, sum(sgst) AS sgst,
                               sum(taxable + cgst + sgst) AS total
                        FROM (
                          SELECT CASE WHEN i.customer_gstin_snapshot IS NULL THEN 'B2C' ELSE 'B2B' END AS supply_type,
                                 COALESCE(ii.hsn_code_snapshot, '') AS hsn,
                                 ii.unit_snapshot AS uqc,
                                 ii.tax_rate,
                                 ii.quantity AS qty,
                                 ii.taxable_amount AS taxable,
                                 ii.cgst_amount AS cgst,
                                 ii.sgst_amount AS sgst
                          FROM invoices i
                          JOIN invoice_items ii ON ii.shop_id = i.shop_id AND ii.invoice_id = i.id
                          WHERE i.shop_id = :shopId
                            AND i.created_at >= :start
                            AND i.created_at < :end
                            AND i.gst_registration_type_snapshot = 'REGULAR'
                          UNION ALL
                          SELECT CASE WHEN i.customer_gstin_snapshot IS NULL THEN 'B2C' ELSE 'B2B' END,
                                 COALESCE(ii.hsn_code_snapshot, ''),
                                 ii.unit_snapshot,
                                 ii.tax_rate,
                                 -ri.quantity,
                                 -ri.taxable_amount,
                                 -ri.cgst_amount,
                                 -ri.sgst_amount
                          FROM sales_returns r
                          JOIN sales_return_items ri ON ri.shop_id = r.shop_id AND ri.return_id = r.id
                          JOIN invoice_items ii ON ii.shop_id = ri.shop_id AND ii.id = ri.invoice_item_id
                          JOIN invoices i ON i.shop_id = r.shop_id AND i.id = r.invoice_id
                          WHERE r.shop_id = :shopId
                            AND r.created_at >= :start
                            AND r.created_at < :end
                            AND i.gst_registration_type_snapshot = 'REGULAR'
                        ) x
                        GROUP BY supply_type, hsn, uqc, tax_rate
                        ORDER BY supply_type, hsn, tax_rate
                        """)
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query((rs, n) -> List.<Object>of(
                        rs.getString("supply_type"),
                        rs.getString("hsn"),
                        rs.getString("uqc"),
                        Money.round2(rs.getBigDecimal("tax_rate")),
                        rs.getBigDecimal("quantity").setScale(3, RoundingMode.HALF_UP),
                        Money.round2(rs.getBigDecimal("total")),
                        Money.round2(rs.getBigDecimal("taxable")),
                        Money.ZERO,
                        Money.round2(rs.getBigDecimal("cgst")),
                        Money.round2(rs.getBigDecimal("sgst")),
                        Money.ZERO))
                .list();
        return CsvWriter.write(HSN_HEADER, rows);
    }

    private byte[] exportDocs(UUID shopId, OffsetDateTime start, OffsetDateTime end) {
        List<List<Object>> rows = jdbc.sql("""
                        SELECT nature, from_no, to_no, total
                        FROM (
                          SELECT 'Invoices for outward supply' AS nature,
                                 min(invoice_number) AS from_no,
                                 max(invoice_number) AS to_no,
                                 count(*) AS total
                          FROM invoices
                          WHERE shop_id = :shopId AND created_at >= :start AND created_at < :end
                          UNION ALL
                          SELECT 'Credit Note' AS nature,
                                 min(return_number) AS from_no,
                                 max(return_number) AS to_no,
                                 count(*) AS total
                          FROM sales_returns
                          WHERE shop_id = :shopId AND created_at >= :start AND created_at < :end
                        ) docs
                        WHERE total > 0
                        """)
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query((rs, n) -> List.<Object>of(
                        rs.getString("nature"),
                        nonNull(rs.getString("from_no")),
                        nonNull(rs.getString("to_no")),
                        rs.getLong("total"),
                        0))
                .list();
        return CsvWriter.write(DOCS_HEADER, rows);
    }

    private ShopTaxInfo requireRegularShop(UUID shopId) {
        ShopTaxInfo info = jdbc.sql("""
                        SELECT gst_registration_type, gstin, state_code
                        FROM shops WHERE id = :shopId
                        """)
                .param("shopId", shopId)
                .query((rs, n) -> new ShopTaxInfo(
                        GstRegistrationType.valueOf(rs.getString("gst_registration_type")),
                        rs.getString("gstin"),
                        rs.getString("state_code")))
                .optional()
                .orElseThrow(() -> ApiException.notFound("Shop"));
        if (info.gstRegistrationType() != GstRegistrationType.REGULAR) {
            throw new ApiException(ErrorCode.GST_NOT_REGISTERED,
                    "GSTR-1 export requires a REGULAR GST registration");
        }
        return info;
    }

    private static YearMonth parseMonth(String month) {
        try {
            return YearMonth.parse(month);
        } catch (DateTimeParseException | NullPointerException e) {
            throw ApiException.invalid("month", "Month must be in YYYY-MM format");
        }
    }

    private static String formatDate(Instant instant) {
        return DATE_FMT.format(instant);
    }

    private static String nonNull(String value) {
        return value == null ? "" : value;
    }
}
