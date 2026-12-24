package com.shopos.analytics;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shopos.common.security.JwtService;
import com.shopos.support.IntegrationTest;
import com.shopos.support.TestFixtures;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

class AnalyticsTest extends IntegrationTest {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper mapper;
    @Autowired
    TestFixtures fixtures;
    @Autowired
    JwtService jwt;
    @Autowired
    Clock clock;

    @Test
    void saleAndPartialReturnComputeExpectedDashboardAndRejectOver366Days() throws Exception {
        var tenant = fixtures.tenant("9700000001");
        String ownerBearer = "Bearer " + jwt.issue(
                tenant.owner().userId(), tenant.owner().shopId(), tenant.owner().role(), 0, false).token();
        String cashierBearer = "Bearer " + tenant.cashierToken();

        // Switch shop to REGULAR GST so tax applies cleanly
        mvc.perform(put("/api/v1/shop")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Analytics Shop","phone":"9700000001","addressLine":null,"city":"Pune",
                                 "stateCode":"27","pincode":"411001","gstRegistrationType":"REGULAR",
                                 "gstin":"27ABCDE1234F1Z5","upiId":null,"upiPayeeName":null,"invoicePrefix":"ANL"}
                                """))
                .andExpect(status().isOk());

        // Product: sellingPrice 105.00 (taxable 100 + 5% tax), costPrice 80.00 -> profit 20/unit
        String prodJson = mvc.perform(post("/api/v1/products")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Tea 500g","sku":null,"barcode":null,"category":"General",
                                 "unit":"PAC","hsnCode":"0902","sellingPrice":105.00,"mrp":120.00,
                                 "costPrice":80.00,"taxRate":5.00,"taxInclusive":true,
                                 "stockQty":10,"lowStockThreshold":5,"attributesJson":{}}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID productId = UUID.fromString(mapper.readTree(prodJson).get("id").asText());

        // Sell 3 units = 315.00 (CASH 200 + UPI 115) -> gross profit = 60.00
        String invJson = mvc.perform(post("/api/v1/invoices")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","expectedGrandTotal":315.00,"customerId":null,
                                 "items":[{"productId":"%s","quantity":3,"lineDiscountAmount":0,"serialNumbers":[]}],
                                 "billDiscount":null,
                                 "paymentDetails":{"splits":[
                                   {"mode":"CASH","amount":200.00,"reference":null},
                                   {"mode":"UPI","amount":115.00,"reference":null}
                                 ],"cashTendered":200.00,"changeReturned":null}}
                                """.formatted(UUID.randomUUID(), productId)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode invNode = mapper.readTree(invJson);
        UUID invoiceId = UUID.fromString(invNode.get("id").asText());
        UUID invoiceItemId = UUID.fromString(invNode.get("items").get(0).get("id").asText());

        // Partial return of 1 unit (restocked: true) -> refund 105.00, reverses 20.00 profit
        mvc.perform(post("/api/v1/invoices/{id}/returns", invoiceId)
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","refundMode":"CASH","reason":"Returned 1",
                                 "items":[{"invoiceItemId":"%s","quantity":1,"restocked":true,"serialNumbers":[]}]}
                                """.formatted(UUID.randomUUID(), invoiceItemId)))
                .andExpect(status().isCreated());

        LocalDate today = LocalDate.ofInstant(clock.instant(), IST);
        LocalDate yesterday = today.minusDays(1);

        mvc.perform(get("/api/v1/analytics/dashboard")
                        .param("from", yesterday.toString())
                        .param("to", today.toString())
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.netSales").value(210.00))
                .andExpect(jsonPath("$.billCount").value(1))
                .andExpect(jsonPath("$.averageBill").value(315.00))
                .andExpect(jsonPath("$.grossProfit").value(40.00))
                .andExpect(jsonPath("$.paymentSplit[0].mode").value("CASH"))
                .andExpect(jsonPath("$.paymentSplit[0].amount").value(200.00))
                .andExpect(jsonPath("$.paymentSplit[1].mode").value("UPI"))
                .andExpect(jsonPath("$.paymentSplit[1].amount").value(115.00))
                .andExpect(jsonPath("$.salesTrend.length()").value(2))
                .andExpect(jsonPath("$.salesTrend[0].date").value(yesterday.toString()))
                .andExpect(jsonPath("$.salesTrend[0].netSales").value(0))
                .andExpect(jsonPath("$.salesTrend[0].billCount").value(0))
                .andExpect(jsonPath("$.salesTrend[1].date").value(today.toString()))
                .andExpect(jsonPath("$.salesTrend[1].netSales").value(210.00))
                .andExpect(jsonPath("$.salesTrend[1].billCount").value(1))
                .andExpect(jsonPath("$.topProducts[0].productId").value(productId.toString()))
                .andExpect(jsonPath("$.topProducts[0].quantity").value(2))
                .andExpect(jsonPath("$.topProducts[0].netSales").value(210.00));

        // 367-day inclusive range -> 400 VALIDATION_FAILED
        mvc.perform(get("/api/v1/analytics/dashboard")
                        .param("from", "2026-01-01")
                        .param("to", "2027-01-02")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        // Cashier forbidden on analytics
        mvc.perform(get("/api/v1/analytics/dashboard")
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }
}
