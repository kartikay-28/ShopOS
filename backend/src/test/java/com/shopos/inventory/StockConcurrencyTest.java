package com.shopos.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.shopos.common.error.ApiException;
import com.shopos.common.model.MovementType;
import com.shopos.common.model.ReferenceType;
import com.shopos.common.security.JwtService;
import com.shopos.common.security.TenantContext;
import com.shopos.inventory.dto.StockCountRequest;
import com.shopos.support.IntegrationTest;
import com.shopos.support.TestFixtures;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

class StockConcurrencyTest extends IntegrationTest {
    @Autowired
    TestFixtures fixtures;
    @Autowired
    InventoryService inventory;
    @Autowired
    TransactionTemplate tx;
    @Autowired
    JdbcClient jdbc;
    @Autowired
    MockMvc mvc;
    @Autowired
    JwtService jwt;

    @Test
    void staleExpectedStockQtyReturnsStockChangedAndCashierIsForbidden() throws Exception {
        var tenant = fixtures.tenant("9400000001");
        UUID productId = fixtures.product(tenant, "Sugar 1kg", "48.00", "40");
        String ownerBearer = "Bearer " + jwt.issue(
                tenant.owner().userId(), tenant.owner().shopId(), tenant.owner().role(), 0, false).token();

        // Cashier gets 403 on stock-counts
        mvc.perform(post("/api/v1/inventory/stock-counts")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tenant.cashierToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"productId":"%s","countedQty":38,"expectedStockQty":40,"note":null}
                                """.formatted(productId)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        // Owner updates stock from 40 to 38
        mvc.perform(post("/api/v1/inventory/stock-counts")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"productId":"%s","countedQty":38,"expectedStockQty":40,"note":"Shelf A"}
                                """.formatted(productId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.quantityDelta").value(-2))
                .andExpect(jsonPath("$.stockBefore").value(40))
                .andExpect(jsonPath("$.stockAfter").value(38));

        // Repeating with stale expectedStockQty=40 returns 409 STOCK_CHANGED with currentStockQty=38
        mvc.perform(post("/api/v1/inventory/stock-counts")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"productId":"%s","countedQty":38,"expectedStockQty":40,"note":"Retry"}
                                """.formatted(productId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STOCK_CHANGED"))
                .andExpect(jsonPath("$.currentStockQty").value(38));
    }

    @Test
    void parallelCountsAndSalesFinishWithoutDeadlockAndMovementsMatchFinalStock() throws Exception {
        var tenant = fixtures.tenant("9400000002");
        UUID productId = fixtures.product(tenant, "Concurrent Item", "100.00", "30");
        var start = new CountDownLatch(1);
        List<Callable<String>> tasks = new ArrayList<>();

        for (int i = 0; i < 25; i++) {
            final int counted = 20 + (i % 5);
            tasks.add(() -> TenantContext.runAs(tenant.owner(), () -> {
                await(start);
                try {
                    inventory.recordStockCount(new StockCountRequest(
                            productId, BigDecimal.valueOf(counted), new BigDecimal("30"), "parallel count"));
                    return "OK";
                } catch (ApiException e) {
                    return e.code().name();
                }
            }));

            tasks.add(() -> TenantContext.runAs(tenant.cashier(), () -> {
                await(start);
                try {
                    tx.executeWithoutResult(status -> {
                        var change = inventory.deductForSale(productId, "Concurrent Item", BigDecimal.ONE);
                        inventory.record(List.of(change), MovementType.SALE, ReferenceType.INVOICE,
                                UUID.randomUUID(), Instant.now());
                    });
                    return "OK";
                } catch (ApiException e) {
                    return e.code().name();
                }
            }));
        }

        List<String> results = new ArrayList<>();
        try (var pool = Executors.newFixedThreadPool(8)) {
            List<Future<String>> futures = tasks.stream().map(pool::submit).toList();
            start.countDown();
            for (Future<String> future : futures) {
                results.add(future.get(60, TimeUnit.SECONDS));
            }
        }

        assertThat(results).allMatch(r -> r.equals("OK")
                || r.equals("INSUFFICIENT_STOCK")
                || r.equals("STOCK_CHANGED"));

        BigDecimal finalStock = jdbc.sql("SELECT stock_qty FROM products WHERE id = :id")
                .param("id", productId).query(BigDecimal.class).single();
        BigDecimal movementSum = jdbc.sql("SELECT COALESCE(sum(quantity_delta), 0) FROM inventory_movements WHERE product_id = :id")
                .param("id", productId).query(BigDecimal.class).single();

        assertThat(finalStock).isGreaterThanOrEqualTo(BigDecimal.ZERO);
        assertThat(movementSum).isEqualByComparingTo(finalStock);
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }
}
