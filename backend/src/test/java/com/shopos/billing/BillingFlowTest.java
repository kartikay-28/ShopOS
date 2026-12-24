package com.shopos.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shopos.billing.dto.CartItemRequest;
import com.shopos.billing.dto.InvoiceCreateRequest;
import com.shopos.billing.dto.PaymentDetails;
import com.shopos.billing.dto.PaymentSplit;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.PaymentMode;
import com.shopos.common.security.JwtService;
import com.shopos.common.security.TenantContext;
import com.shopos.shop.ShopRepository;
import com.shopos.shop.dto.ShopConfig;
import com.shopos.support.IntegrationTest;
import com.shopos.support.TestFixtures;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

class BillingFlowTest extends IntegrationTest {
    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper mapper;
    @Autowired
    TestFixtures fixtures;
    @Autowired
    BillingService billing;
    @Autowired
    SerialRegistry serialRegistry;
    @Autowired
    ShopRepository shops;
    @Autowired
    JwtService jwt;
    @Autowired
    JdbcClient jdbc;

    @Test
    void replayPriceChangedRollbackCashierCapCreditLimitAppendOnlyAndPublicBill() throws Exception {
        var tenant = fixtures.tenant("9600000001");
        String ownerBearer = "Bearer " + jwt.issue(
                tenant.owner().userId(), tenant.owner().shopId(), tenant.owner().role(), 0, false).token();
        String cashierBearer = "Bearer " + tenant.cashierToken();

        UUID itemA = fixtures.product(tenant, "Soap", "100.00", "10");
        UUID itemB = fixtures.product(tenant, "Oil", "200.00", "1");

        // Create customer with credit limit 500
        String custJson = mvc.perform(post("/api/v1/customers")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Anita Verma","phone":"9600000011","gstin":null,
                                 "addressLine":null,"creditLimit":500.00}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID customerId = UUID.fromString(mapper.readTree(custJson).get("id").asText());

        // Cashier discount above 5% cap -> 403 DISCOUNT_LIMIT_EXCEEDED
        mvc.perform(post("/api/v1/invoices/preview")
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"items":[{"productId":"%s","quantity":1,"lineDiscountAmount":10,"serialNumbers":[]}],
                                 "billDiscount":null,"customerId":null}
                                """.formatted(itemA)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("DISCOUNT_LIMIT_EXCEEDED"));

        // Oversized line discount reports items[0].lineDiscountAmount field error -> 400
        mvc.perform(post("/api/v1/invoices/preview")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"items":[{"productId":"%s","quantity":1,"lineDiscountAmount":150,"serialNumbers":[]}],
                                 "billDiscount":null,"customerId":null}
                                """.formatted(itemA)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.errors[0].field").value("items[0].lineDiscountAmount"));

        // Rollback on second line out of stock leaves itemA stock and invoice sequence untouched
        mvc.perform(post("/api/v1/invoices")
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","expectedGrandTotal":500.00,"customerId":null,
                                 "items":[
                                   {"productId":"%s","quantity":1,"lineDiscountAmount":0,"serialNumbers":[]},
                                   {"productId":"%s","quantity":2,"lineDiscountAmount":0,"serialNumbers":[]}
                                 ],
                                 "billDiscount":null,
                                 "paymentDetails":{"splits":[{"mode":"CASH","amount":500.00,"reference":null}],
                                                   "cashTendered":null,"changeReturned":null}}
                                """.formatted(UUID.randomUUID(), itemA, itemB)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INSUFFICIENT_STOCK"));

        assertThat(jdbc.sql("SELECT stock_qty FROM products WHERE id = :id")
                .param("id", itemA).query(BigDecimal.class).single()).isEqualByComparingTo("10");
        assertThat(jdbc.sql("SELECT next_invoice_seq FROM shops WHERE id = :id")
                .param("id", tenant.owner().shopId()).query(Integer.class).single()).isEqualTo(1);

        // PRICE_CHANGED when expectedGrandTotal differs -> 409 with serverGrandTotal
        mvc.perform(post("/api/v1/invoices")
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","expectedGrandTotal":99.00,"customerId":null,
                                 "items":[{"productId":"%s","quantity":1,"lineDiscountAmount":0,"serialNumbers":[]}],
                                 "billDiscount":null,
                                 "paymentDetails":{"splits":[{"mode":"CASH","amount":99.00,"reference":null}],
                                                   "cashTendered":null,"changeReturned":null}}
                                """.formatted(UUID.randomUUID(), itemA)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PRICE_CHANGED"))
                .andExpect(jsonPath("$.serverGrandTotal").value(100.00));

        // Credit limit exceeded (600 > 500) -> 409 CREDIT_LIMIT_EXCEEDED, stock untouched
        mvc.perform(post("/api/v1/invoices")
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","expectedGrandTotal":300.00,"customerId":"%s",
                                 "items":[{"productId":"%s","quantity":3,"lineDiscountAmount":0,"serialNumbers":[]}],
                                 "billDiscount":null,
                                 "paymentDetails":{"splits":[{"mode":"CREDIT","amount":300.00,"reference":null}],
                                                   "cashTendered":null,"changeReturned":null}}
                                """.formatted(UUID.randomUUID(), customerId, itemA)))
                .andExpect(status().isCreated());

        mvc.perform(post("/api/v1/invoices")
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","expectedGrandTotal":300.00,"customerId":"%s",
                                 "items":[{"productId":"%s","quantity":3,"lineDiscountAmount":0,"serialNumbers":[]}],
                                 "billDiscount":null,
                                 "paymentDetails":{"splits":[{"mode":"CREDIT","amount":300.00,"reference":null}],
                                                   "cashTendered":null,"changeReturned":null}}
                                """.formatted(UUID.randomUUID(), customerId, itemA)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CREDIT_LIMIT_EXCEEDED"));

        assertThat(jdbc.sql("SELECT stock_qty FROM products WHERE id = :id")
                .param("id", itemA).query(BigDecimal.class).single()).isEqualByComparingTo("7");

        // Idempotent replay: 201 then 200, stock deducted once, key reuse with different body -> 409
        UUID replayKey = UUID.randomUUID();
        String replayBody = """
                {"idempotencyKey":"%s","expectedGrandTotal":200.00,"customerId":"%s",
                 "items":[{"productId":"%s","quantity":2,"lineDiscountAmount":0,"serialNumbers":[]}],
                 "billDiscount":null,
                 "paymentDetails":{"splits":[{"mode":"UPI","amount":200.00,"reference":"UTR-SECRET-99"}],
                                   "cashTendered":null,"changeReturned":null}}
                """.formatted(replayKey, customerId, itemA);

        String invJson = mvc.perform(post("/api/v1/invoices")
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(replayBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.items[0].costPriceSnapshot").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        JsonNode invNode = mapper.readTree(invJson);
        UUID invoiceId = UUID.fromString(invNode.get("id").asText());
        UUID invoiceItemId = UUID.fromString(invNode.get("items").get(0).get("id").asText());
        String publicToken = invNode.get("publicToken").asText();

        mvc.perform(post("/api/v1/invoices")
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(replayBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(invoiceId.toString()));

        assertThat(jdbc.sql("SELECT stock_qty FROM products WHERE id = :id")
                .param("id", itemA).query(BigDecimal.class).single()).isEqualByComparingTo("5");

        // Reusing same key with different payload -> 409 IDEMPOTENCY_KEY_REUSED
        mvc.perform(post("/api/v1/invoices")
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","expectedGrandTotal":200.00,"customerId":null,
                                 "items":[{"productId":"%s","quantity":1,"lineDiscountAmount":0,"serialNumbers":[]}],
                                 "billDiscount":null,
                                 "paymentDetails":{"splits":[{"mode":"CASH","amount":200.00,"reference":null}],
                                                   "cashTendered":null,"changeReturned":null}}
                                """.formatted(replayKey, itemB)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));

        // Pay off customer's 300.00 udhaar, then UDHAAR return fails with UDHAAR_REFUND_EXCEEDED_BALANCE
        UUID paymentKey = UUID.randomUUID();
        String paymentBody = """
                {"idempotencyKey":"%s","amount":300.00,"paymentMode":"CASH","note":null}
                """.formatted(paymentKey);
        mvc.perform(post("/api/v1/customers/{id}/payments", customerId)
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(paymentBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.balanceAfter").value(0));

        // Deactivate customer with 0 balance, then replay payment -> 200; new payment key -> 404
        mvc.perform(delete("/api/v1/customers/{id}", customerId)
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isNoContent());

        mvc.perform(post("/api/v1/customers/{id}/payments", customerId)
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(paymentBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.balanceAfter").value(0));

        mvc.perform(post("/api/v1/customers/{id}/payments", customerId)
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","amount":10.00,"paymentMode":"CASH","note":null}
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isNotFound());

        mvc.perform(post("/api/v1/invoices/{id}/returns", invoiceId)
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","refundMode":"UDHAAR","reason":"Damaged",
                                 "items":[{"invoiceItemId":"%s","quantity":1,"restocked":true,"serialNumbers":[]}]}
                                """.formatted(UUID.randomUUID(), invoiceItemId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("UDHAAR_REFUND_EXCEEDED_BALANCE"));

        // Append-only trigger rejects direct UPDATE on customer_ledger_entries
        assertThatThrownBy(() -> jdbc.sql("UPDATE customer_ledger_entries SET amount = 0 WHERE customer_id = :id")
                .param("id", customerId).update())
                .isInstanceOf(DataIntegrityViolationException.class);

        // Public bill omits cost, internal ids, payment references, udhaar balance, and masks phone
        String publicJson = mvc.perform(get("/api/v1/public/bills/{token}", publicToken))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Robots-Tag", "noindex"))
                .andExpect(jsonPath("$.customerPhoneMasked").value("XXXXXX0011"))
                .andExpect(jsonPath("$.grandTotal").value(200.00))
                .andReturn().getResponse().getContentAsString();
        assertThat(publicJson)
                .doesNotContain("costPrice")
                .doesNotContain("UTR-SECRET-99")
                .doesNotContain("udhaarBalance")
                .doesNotContain("customerId");
    }

    @Test
    void serialTrackingPreventsResaleUntilReturnedAndResetsNumberAcrossFinancialYear() throws Exception {
        var tenant = fixtures.tenant("9600000002");
        String ownerBearer = "Bearer " + jwt.issue(
                tenant.owner().userId(), tenant.owner().shopId(), tenant.owner().role(), 0, false).token();

        mvc.perform(put("/api/v1/shop/type")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"shopType\":\"ELECTRONICS\"}"))
                .andExpect(status().isOk());

        String prodJson = mvc.perform(post("/api/v1/products")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Phone 5G","sku":null,"barcode":null,"category":"Phones",
                                 "unit":"NOS","hsnCode":"8517","sellingPrice":1000.00,"mrp":null,
                                 "costPrice":800.00,"taxRate":0,"taxInclusive":true,
                                 "stockQty":5,"lowStockThreshold":1,"attributesJson":{"serialTracked":true}}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID phoneId = UUID.fromString(mapper.readTree(prodJson).get("id").asText());

        // Fractional qty on a serial-tracked item fails validation cleanly (400)
        ShopConfig electronicsConfig = shops.findById(tenant.owner().shopId()).orElseThrow().getConfigJson();
        var prodEntity = new com.shopos.catalog.Product();
        prodEntity.setId(phoneId);
        prodEntity.setName("Phone 5G");
        prodEntity.setAttributesJson(java.util.Map.of("serialTracked", true));
        assertThatThrownBy(() -> serialRegistry.validate(
                electronicsConfig,
                List.of(prodEntity),
                List.of(new CartItemRequest(phoneId, new BigDecimal("1.500"), BigDecimal.ZERO, List.of("SN-X")))))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException apiEx = (ApiException) ex;
                    assertThat(apiEx.code()).isEqualTo(ErrorCode.VALIDATION_FAILED);
                    assertThat(apiEx.properties().get("errors").toString()).contains("items[0].quantity");
                });

        // Sell SN-100
        String invJson = mvc.perform(post("/api/v1/invoices")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","expectedGrandTotal":1000.00,"customerId":null,
                                 "items":[{"productId":"%s","quantity":1,"lineDiscountAmount":0,"serialNumbers":["SN-100"]}],
                                 "billDiscount":null,
                                 "paymentDetails":{"splits":[{"mode":"CASH","amount":1000.00,"reference":null}],
                                                   "cashTendered":null,"changeReturned":null}}
                                """.formatted(UUID.randomUUID(), phoneId)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode invNode = mapper.readTree(invJson);
        UUID invoiceId = UUID.fromString(invNode.get("id").asText());
        UUID invoiceItemId = UUID.fromString(invNode.get("items").get(0).get("id").asText());

        // Reselling SN-100 before return -> 409 SERIAL_ALREADY_SOLD
        mvc.perform(post("/api/v1/invoices")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","expectedGrandTotal":1000.00,"customerId":null,
                                 "items":[{"productId":"%s","quantity":1,"lineDiscountAmount":0,"serialNumbers":["SN-100"]}],
                                 "billDiscount":null,
                                 "paymentDetails":{"splits":[{"mode":"CASH","amount":1000.00,"reference":null}],
                                                   "cashTendered":null,"changeReturned":null}}
                                """.formatted(UUID.randomUUID(), phoneId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("SERIAL_ALREADY_SOLD"))
                .andExpect(jsonPath("$.serialNumbers[0]").value("SN-100"));

        // Return SN-100 -> can then be sold again
        mvc.perform(post("/api/v1/invoices/{id}/returns", invoiceId)
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","refundMode":"CASH","reason":"Returned",
                                 "items":[{"invoiceItemId":"%s","quantity":1,"restocked":true,"serialNumbers":["SN-100"]}]}
                                """.formatted(UUID.randomUUID(), invoiceItemId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.returnNumber").isNotEmpty());

        // FY boundary: 2027-03-31 23:30 IST (2627) -> 2027-04-01 00:30 IST (2728) resets sequence to 000001
        var fyTenant = fixtures.tenant("9600000003");
        UUID plainItem = fixtures.product(fyTenant, "Pen", "10.00", "10");

        var fy1 = TenantContext.runAs(fyTenant.owner(), () -> billing.createInvoice(
                new InvoiceCreateRequest(UUID.randomUUID(), new BigDecimal("10.00"), null,
                        List.of(new CartItemRequest(plainItem, BigDecimal.ONE, BigDecimal.ZERO, List.of())),
                        null, new PaymentDetails(List.of(new PaymentSplit(
                                PaymentMode.CASH, new BigDecimal("10.00"), null)), null, null)),
                Instant.parse("2027-03-31T18:00:00Z")));

        var fy2 = TenantContext.runAs(fyTenant.owner(), () -> billing.createInvoice(
                new InvoiceCreateRequest(UUID.randomUUID(), new BigDecimal("10.00"), null,
                        List.of(new CartItemRequest(plainItem, BigDecimal.ONE, BigDecimal.ZERO, List.of())),
                        null, new PaymentDetails(List.of(new PaymentSplit(
                                PaymentMode.CASH, new BigDecimal("10.00"), null)), null, null)),
                Instant.parse("2027-03-31T19:00:00Z")));

        assertThat(fy1.invoice().invoiceNumber()).isEqualTo("TST/2627/000001");
        assertThat(fy2.invoice().invoiceNumber()).isEqualTo("TST/2728/000001");
    }
}
