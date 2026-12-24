package com.shopos.analytics;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shopos.analytics.dto.DailySales;
import com.shopos.analytics.dto.DashboardResponse;
import com.shopos.analytics.dto.PaymentModeTotal;
import com.shopos.analytics.dto.TopProduct;
import com.shopos.analytics.dto.UdhaarSummaryResponse;
import com.shopos.catalog.dto.ProductResponse;
import com.shopos.common.error.ApiException;
import com.shopos.common.model.BarcodeSource;
import com.shopos.common.model.PaymentMode;
import com.shopos.common.model.Unit;
import com.shopos.common.security.TenantContext;
import com.shopos.common.util.Money;
import com.shopos.customer.dto.CustomerResponse;
import com.shopos.shop.dto.ShopConfig;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AnalyticsService {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};

    private final JdbcClient jdbc;
    private final ObjectMapper mapper;
    private final Clock clock;

    public AnalyticsService(JdbcClient jdbc, ObjectMapper mapper, Clock clock) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public DashboardResponse dashboard(LocalDate from, LocalDate to) {
        UUID shopId = TenantContext.shopId();
        LocalDate today = LocalDate.ofInstant(clock.instant(), IST);
        LocalDate startDate = from != null ? from : today;
        LocalDate endDate = to != null ? to : today;

        if (startDate.isAfter(endDate)) {
            throw ApiException.invalid("from", "from date must not be after to date");
        }
        long inclusiveDays = ChronoUnit.DAYS.between(startDate, endDate) + 1;
        if (inclusiveDays > 366) {
            throw ApiException.invalid("to", "Date range cannot exceed 366 days");
        }

        OffsetDateTime start = startDate.atStartOfDay(IST).toInstant().atOffset(ZoneOffset.UTC);
        OffsetDateTime end = endDate.plusDays(1).atStartOfDay(IST).toInstant().atOffset(ZoneOffset.UTC);

        // A. bill count and gross sales
        record SalesSummary(long billCount, BigDecimal sales) {}
        SalesSummary salesSummary = jdbc.sql("""
                        SELECT count(*) AS bill_count, COALESCE(sum(grand_total), 0) AS sales
                        FROM invoices
                        WHERE shop_id = :shopId AND created_at >= :start AND created_at < :end
                        """)
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query((rs, n) -> new SalesSummary(rs.getLong("bill_count"), rs.getBigDecimal("sales")))
                .single();

        // B. refunds (by return date)
        BigDecimal refunds = jdbc.sql("""
                        SELECT COALESCE(sum(refund_total), 0)
                        FROM sales_returns
                        WHERE shop_id = :shopId AND created_at >= :start AND created_at < :end
                        """)
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query(BigDecimal.class)
                .single();

        // C. profit on sales
        BigDecimal profitOnSales = jdbc.sql("""
                        SELECT COALESCE(sum(ii.taxable_amount - round(ii.cost_price_snapshot * ii.quantity, 2)), 0)
                        FROM invoice_items ii
                        JOIN invoices i ON i.shop_id = ii.shop_id AND i.id = ii.invoice_id
                        WHERE ii.shop_id = :shopId AND i.created_at >= :start AND i.created_at < :end
                        """)
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query(BigDecimal.class)
                .single();

        // D. profit reversed by returns
        BigDecimal profitReversed = jdbc.sql("""
                        SELECT COALESCE(sum(ri.taxable_amount
                               - CASE WHEN ri.restocked THEN round(ii.cost_price_snapshot * ri.quantity, 2) ELSE 0 END), 0)
                        FROM sales_return_items ri
                        JOIN sales_returns r ON r.shop_id = ri.shop_id AND r.id = ri.return_id
                        JOIN invoice_items ii ON ii.shop_id = ri.shop_id AND ii.id = ri.invoice_item_id
                        WHERE ri.shop_id = :shopId AND r.created_at >= :start AND r.created_at < :end
                        """)
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query(BigDecimal.class)
                .single();

        // E. collections by payment mode (gross)
        List<PaymentModeTotal> paymentSplit = jdbc.sql("""
                        SELECT s ->> 'mode' AS mode, sum((s ->> 'amount')::numeric) AS amount
                        FROM invoices i
                        CROSS JOIN LATERAL jsonb_array_elements(i.payment_details -> 'splits') AS s
                        WHERE i.shop_id = :shopId AND i.created_at >= :start AND i.created_at < :end
                        GROUP BY 1
                        ORDER BY 1
                        """)
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query((rs, n) -> new PaymentModeTotal(
                        PaymentMode.valueOf(rs.getString("mode")),
                        Money.round2(rs.getBigDecimal("amount"))))
                .list();

        // F. daily trend, zero-filled
        List<DailySales> salesTrend = jdbc.sql("""
                        SELECT d::date AS date,
                               COALESCE(s.sales, 0) - COALESCE(r.refunds, 0) AS net_sales,
                               COALESCE(s.bills, 0) AS bill_count
                        FROM generate_series(CAST(:from AS date), CAST(:to AS date), interval '1 day') AS d
                        LEFT JOIN (
                            SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date AS day,
                                   sum(grand_total) AS sales,
                                   count(*) AS bills
                            FROM invoices
                            WHERE shop_id = :shopId AND created_at >= :start AND created_at < :end
                            GROUP BY 1
                        ) s ON s.day = d::date
                        LEFT JOIN (
                            SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date AS day,
                                   sum(refund_total) AS refunds
                            FROM sales_returns
                            WHERE shop_id = :shopId AND created_at >= :start AND created_at < :end
                            GROUP BY 1
                        ) r ON r.day = d::date
                        ORDER BY 1
                        """)
                .param("from", startDate.toString())
                .param("to", endDate.toString())
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query((rs, n) -> new DailySales(
                        rs.getObject("date", LocalDate.class),
                        Money.round2(rs.getBigDecimal("net_sales")),
                        rs.getLong("bill_count")))
                .list();

        // G. top 10 products sold in range, net of returns
        List<TopProduct> topProducts = jdbc.sql("""
                        SELECT ii.product_id,
                               max(ii.product_name_snapshot) AS product_name,
                               sum(ii.quantity - ii.returned_quantity) AS quantity,
                               sum(round(ii.line_total * (ii.quantity - ii.returned_quantity) / ii.quantity, 2)) AS net_sales
                        FROM invoice_items ii
                        JOIN invoices i ON i.shop_id = ii.shop_id AND i.id = ii.invoice_id
                        WHERE ii.shop_id = :shopId AND i.created_at >= :start AND i.created_at < :end
                        GROUP BY ii.product_id
                        HAVING sum(ii.quantity - ii.returned_quantity) > 0
                        ORDER BY net_sales DESC, product_name
                        LIMIT 10
                        """)
                .param("shopId", shopId)
                .param("start", start)
                .param("end", end)
                .query((rs, n) -> new TopProduct(
                        rs.getObject("product_id", UUID.class),
                        rs.getString("product_name"),
                        rs.getBigDecimal("quantity").setScale(3, RoundingMode.HALF_UP),
                        Money.round2(rs.getBigDecimal("net_sales"))))
                .list();

        // H. low stock count
        long lowStockCount = jdbc.sql("""
                        SELECT count(*) FROM products
                        WHERE shop_id = :shopId AND is_active AND stock_qty <= low_stock_threshold
                        """)
                .param("shopId", shopId)
                .query(Long.class)
                .single();

        // I. udhaar outstanding
        BigDecimal udhaarOutstanding = jdbc.sql("""
                        SELECT COALESCE(sum(udhaar_balance), 0) FROM customers
                        WHERE shop_id = :shopId
                        """)
                .param("shopId", shopId)
                .query(BigDecimal.class)
                .single();

        BigDecimal netSales = Money.round2(salesSummary.sales().subtract(refunds));
        BigDecimal averageBill = salesSummary.billCount() == 0
                ? Money.ZERO
                : salesSummary.sales().divide(BigDecimal.valueOf(salesSummary.billCount()), 2, RoundingMode.HALF_UP);
        BigDecimal grossProfit = Money.round2(profitOnSales.subtract(profitReversed));

        return new DashboardResponse(
                startDate,
                endDate,
                netSales,
                salesSummary.billCount(),
                averageBill,
                grossProfit,
                paymentSplit,
                salesTrend,
                topProducts,
                lowStockCount,
                Money.round2(udhaarOutstanding));
    }

    @Transactional(readOnly = true)
    public List<ProductResponse> lowStock() {
        UUID shopId = TenantContext.shopId();
        return jdbc.sql("""
                        SELECT id, name, sku, barcode, barcode_source, category, unit, hsn_code,
                               selling_price, mrp, cost_price, tax_rate, tax_inclusive, stock_qty,
                               low_stock_threshold, image_url, image_public_id,
                               attributes_json::text AS attributes_json, is_active, created_at, updated_at
                        FROM products
                        WHERE shop_id = :shopId AND is_active AND stock_qty <= low_stock_threshold
                        ORDER BY (stock_qty - low_stock_threshold) ASC, name ASC
                        """)
                .param("shopId", shopId)
                .query((rs, n) -> mapProduct(rs))
                .list();
    }

    @Transactional(readOnly = true)
    public UdhaarSummaryResponse udhaar() {
        UUID shopId = TenantContext.shopId();
        List<CustomerResponse> customers = jdbc.sql("""
                        SELECT id, name, phone, gstin, address_line, udhaar_balance, credit_limit,
                               is_active, created_at, updated_at
                        FROM customers
                        WHERE shop_id = :shopId AND udhaar_balance > 0
                        ORDER BY udhaar_balance DESC, name ASC
                        """)
                .param("shopId", shopId)
                .query((rs, n) -> new CustomerResponse(
                        rs.getObject("id", UUID.class),
                        rs.getString("name"),
                        rs.getString("phone"),
                        rs.getString("gstin"),
                        rs.getString("address_line"),
                        Money.round2(rs.getBigDecimal("udhaar_balance")),
                        rs.getBigDecimal("credit_limit"),
                        rs.getBoolean("is_active"),
                        rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                        rs.getObject("updated_at", OffsetDateTime.class).toInstant()))
                .list();

        BigDecimal total = customers.stream()
                .map(CustomerResponse::udhaarBalance)
                .reduce(Money.ZERO, BigDecimal::add);
        return new UdhaarSummaryResponse(Money.round2(total), customers);
    }

    @Transactional(readOnly = true)
    public List<ProductResponse> expiring() {
        UUID shopId = TenantContext.shopId();
        String configJson = jdbc.sql("SELECT config_json::text FROM shops WHERE id = :shopId")
                .param("shopId", shopId)
                .query(String.class)
                .optional()
                .orElseThrow(() -> ApiException.notFound("Shop"));
        ShopConfig config = readConfig(configJson);
        if (!config.features().trackExpiry()) {
            return List.of();
        }

        String until = LocalDate.ofInstant(clock.instant(), IST).plusDays(30).toString();
        return jdbc.sql("""
                        SELECT id, name, sku, barcode, barcode_source, category, unit, hsn_code,
                               selling_price, mrp, cost_price, tax_rate, tax_inclusive, stock_qty,
                               low_stock_threshold, image_url, image_public_id,
                               attributes_json::text AS attributes_json, is_active, created_at, updated_at
                        FROM products
                        WHERE shop_id = :shopId
                          AND is_active
                          AND stock_qty > 0
                          AND attributes_json ->> 'expiryDate' IS NOT NULL
                          AND attributes_json ->> 'expiryDate' <> ''
                          AND attributes_json ->> 'expiryDate' <= :until
                        ORDER BY (attributes_json ->> 'expiryDate') ASC, name ASC
                        """)
                .param("shopId", shopId)
                .param("until", until)
                .query((rs, n) -> mapProduct(rs))
                .list();
    }

    private ProductResponse mapProduct(ResultSet rs) throws SQLException {
        String bs = rs.getString("barcode_source");
        return new ProductResponse(
                rs.getObject("id", UUID.class),
                rs.getString("name"),
                rs.getString("sku"),
                rs.getString("barcode"),
                bs == null ? null : BarcodeSource.valueOf(bs),
                rs.getString("category"),
                Unit.valueOf(rs.getString("unit")),
                rs.getString("hsn_code"),
                rs.getBigDecimal("selling_price"),
                rs.getBigDecimal("mrp"),
                rs.getBigDecimal("cost_price"),
                rs.getBigDecimal("tax_rate"),
                rs.getBoolean("tax_inclusive"),
                rs.getBigDecimal("stock_qty"),
                rs.getBigDecimal("low_stock_threshold"),
                rs.getString("image_url"),
                rs.getString("image_public_id"),
                readAttributes(rs.getString("attributes_json")),
                rs.getBoolean("is_active"),
                rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                rs.getObject("updated_at", OffsetDateTime.class).toInstant());
    }

    private ShopConfig readConfig(String json) {
        try {
            return mapper.readValue(json, ShopConfig.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Invalid shop config JSON", e);
        }
    }

    private Map<String, Object> readAttributes(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            return mapper.readValue(json, MAP_TYPE);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Invalid product attributes JSON", e);
        }
    }
}
