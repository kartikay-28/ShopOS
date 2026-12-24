package com.shopos.security;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.shopos.common.config.ShopOsProperties;
import com.shopos.common.error.ApiException;
import com.shopos.common.model.Role;
import com.shopos.common.security.JwtService;
import com.shopos.common.security.TenantContext;
import com.shopos.support.IntegrationTest;
import com.shopos.support.TestFixtures;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class TenantIsolationTest extends IntegrationTest {
    private static final String MISSING_PATH = "/api/v1/does-not-exist";
    private static final String OTHER_SECRET = "b3RoZXItdGVzdC1zZWNyZXQtb3RoZXItdGVzdC1zZWNyZXQtMDI=";

    @Autowired
    MockMvc mvc;
    @Autowired
    JdbcClient jdbc;
    @Autowired
    JwtService jwt;
    @Autowired
    ShopOsProperties props;
    @Autowired
    TestFixtures fixtures;

    @Test
    void enforcesAuthenticationAndClearsTenantContext() throws Exception {
        UUID shopA = insertShop("Shop A");
        UUID shopB = insertShop("Shop B");
        UUID activeUser = insertUser(shopA, "Active Cashier", true, 2);
        UUID inactiveUser = insertUser(shopA, "Inactive Cashier", false, 0);

        // 1. No token -> 401 UNAUTHENTICATED, problem+json
        performAndAssertUnauthorized(get(MISSING_PATH));

        // 2. Valid token -> 404 NOT_FOUND
        String validToken = jwt.issue(activeUser, shopA, Role.CASHIER, 2, false).token();
        mvc.perform(get(MISSING_PATH).header(HttpHeaders.AUTHORIZATION, "Bearer " + validToken))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        assertTenantContextCleared();

        // 3. Wrong signature -> 401
        var otherProps = new ShopOsProperties(
                new ShopOsProperties.Jwt(OTHER_SECRET, props.jwt().ttl(), props.jwt().demoTtl()),
                props.cloudinary(), props.cors(), props.publicAppUrl(), props.demo());
        String wrongSigToken = new JwtService(otherProps, Clock.systemUTC())
                .issue(activeUser, shopA, Role.CASHIER, 2, false).token();
        performAndAssertUnauthorized(
                get(MISSING_PATH).header(HttpHeaders.AUTHORIZATION, "Bearer " + wrongSigToken));

        // 4. Expired token -> 401
        Clock pastClock = Clock.fixed(Instant.now().minus(Duration.ofHours(13)), ZoneOffset.UTC);
        String expiredToken = new JwtService(props, pastClock)
                .issue(activeUser, shopA, Role.CASHIER, 2, false).token();
        performAndAssertUnauthorized(
                get(MISSING_PATH).header(HttpHeaders.AUTHORIZATION, "Bearer " + expiredToken));

        // 5. Stale token_version -> 401
        String staleVersionToken = jwt.issue(activeUser, shopA, Role.CASHIER, 1, false).token();
        performAndAssertUnauthorized(
                get(MISSING_PATH).header(HttpHeaders.AUTHORIZATION, "Bearer " + staleVersionToken));

        // 6. Inactive user -> 401
        String inactiveToken = jwt.issue(inactiveUser, shopA, Role.CASHIER, 0, false).token();
        performAndAssertUnauthorized(
                get(MISSING_PATH).header(HttpHeaders.AUTHORIZATION, "Bearer " + inactiveToken));

        // 7. shopId claim not matching user's shop -> 401
        String mismatchedShopToken = jwt.issue(activeUser, shopB, Role.CASHIER, 2, false).token();
        performAndAssertUnauthorized(
                get(MISSING_PATH).header(HttpHeaders.AUTHORIZATION, "Bearer " + mismatchedShopToken));
    }

    @Test
    void anotherShopCannotSeeOrSellMyProduct() throws Exception {
        var a = fixtures.tenant("9500000002");
        var b = fixtures.tenant("9500000003");
        UUID productOfA = fixtures.product(a, "Private to A", "50.00", "5");
        String bearer = "Bearer " + b.cashierToken();

        mvc.perform(get("/api/v1/products/{id}", productOfA).header("Authorization", bearer))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/products/catalog").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.products").isEmpty());
        mvc.perform(post("/api/v1/invoices").header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","expectedGrandTotal":50.00,"customerId":null,
                                 "items":[{"productId":"%s","quantity":1,"lineDiscountAmount":0,"serialNumbers":[]}],
                                 "billDiscount":null,
                                 "paymentDetails":{"splits":[{"mode":"CASH","amount":50.00,"reference":null}],
                                                   "cashTendered":null,"changeReturned":null}}
                                """.formatted(UUID.randomUUID(), productOfA)))
                .andExpect(status().isNotFound());
    }

    @Test
    void shopIdInAPayloadIsRejected() throws Exception {
        var a = fixtures.tenant("9500000004");
        mvc.perform(post("/api/v1/customers").header("Authorization", "Bearer " + a.cashierToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"X","phone":null,"gstin":null,"addressLine":null,"creditLimit":null,
                                 "shopId":"%s"}""".formatted(UUID.randomUUID())))
                .andExpect(status().isBadRequest());
    }

    private void performAndAssertUnauthorized(MockHttpServletRequestBuilder request) throws Exception {
        mvc.perform(request)
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        assertTenantContextCleared();
    }

    private void assertTenantContextCleared() {
        assertThatThrownBy(TenantContext::require).isInstanceOf(ApiException.class);
    }

    private UUID insertShop(String name) {
        return jdbc.sql("""
                        INSERT INTO shops (name, shop_type, state_code, config_json)
                        VALUES (:name, 'GENERAL', '27', '{}'::jsonb)
                        RETURNING id
                        """)
                .param("name", name)
                .query(UUID.class)
                .single();
    }

    private UUID insertUser(UUID shopId, String fullName, boolean active, int tokenVersion) {
        return jdbc.sql("""
                        INSERT INTO users (shop_id, full_name, role, is_active, token_version)
                        VALUES (:shopId, :fullName, 'CASHIER', :active, :tokenVersion)
                        RETURNING id
                        """)
                .param("shopId", shopId)
                .param("fullName", fullName)
                .param("active", active)
                .param("tokenVersion", tokenVersion)
                .query(UUID.class)
                .single();
    }
}
