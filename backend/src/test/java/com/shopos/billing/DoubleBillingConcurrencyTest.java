package com.shopos.billing;

import static org.assertj.core.api.Assertions.assertThat;

import com.shopos.billing.dto.CartItemRequest;
import com.shopos.billing.dto.InvoiceCreateRequest;
import com.shopos.billing.dto.PaymentDetails;
import com.shopos.billing.dto.PaymentSplit;
import com.shopos.common.error.ApiException;
import com.shopos.common.model.PaymentMode;
import com.shopos.common.security.TenantContext;
import com.shopos.support.IntegrationTest;
import com.shopos.support.TestFixtures;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

class DoubleBillingConcurrencyTest extends IntegrationTest {
    @Autowired
    TestFixtures fixtures;
    @Autowired
    BillingService billing;
    @Autowired
    JdbcClient jdbc;

    @Test
    void onlyOneOfTwoCheckoutsGetsTheLastUnit() throws Exception {
        var tenant = fixtures.tenant("9500000001");
        UUID productId = fixtures.product(tenant, "Last unit", "100.00", "1");
        var start = new CountDownLatch(1);

        Callable<String> checkout = () -> TenantContext.runAs(tenant.cashier(), () -> {
            try {
                start.await();
                billing.createInvoice(new InvoiceCreateRequest(UUID.randomUUID(), new BigDecimal("100.00"), null,
                        List.of(new CartItemRequest(productId, BigDecimal.ONE, BigDecimal.ZERO, List.of())), null,
                        new PaymentDetails(List.of(new PaymentSplit(PaymentMode.CASH,
                                new BigDecimal("100.00"), null)), null, null)));
                return "OK";
            } catch (ApiException e) {
                return e.code().name();
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        });

        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(checkout);
            var second = pool.submit(checkout);
            start.countDown();
            assertThat(List.of(first.get(30, TimeUnit.SECONDS), second.get(30, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder("OK", "INSUFFICIENT_STOCK");
        }

        assertThat(jdbc.sql("SELECT stock_qty FROM products WHERE id = :id")
                .param("id", productId).query(BigDecimal.class).single()).isEqualByComparingTo("0");
        assertThat(jdbc.sql("SELECT count(*) FROM inventory_movements WHERE product_id = :id AND movement_type = 'SALE'")
                .param("id", productId).query(Long.class).single()).isEqualTo(1L);
        assertThat(jdbc.sql("SELECT count(*) FROM invoices WHERE shop_id = :id")
                .param("id", tenant.cashier().shopId()).query(Long.class).single()).isEqualTo(1L);
    }
}
