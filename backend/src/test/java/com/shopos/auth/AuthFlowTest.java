package com.shopos.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shopos.common.model.Role;
import com.shopos.common.security.JwtService;
import com.shopos.support.IntegrationTest;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

class AuthFlowTest extends IntegrationTest {
    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper mapper;
    @Autowired
    JdbcClient jdbc;
    @Autowired
    JwtService jwt;

    @Test
    void registerLoginStaffPinSwitchLockoutDeactivationAndRoleChecks() throws Exception {
        String ownerPhone = "9100000001";
        String cashierPhone = "9100000002";

        // Register creates GENERAL / UNREGISTERED / INV shop and OWNER
        String regJson = mvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Ramesh Sharma","phone":"%s","password":"password123",
                                 "shopName":"Sharma Store","stateCode":"27"}
                                """.formatted(ownerPhone)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.user.role").value("OWNER"))
                .andExpect(jsonPath("$.user.isActive").value(true))
                .andExpect(jsonPath("$.user.hasPin").value(false))
                .andExpect(jsonPath("$.shop.shopType").value("GENERAL"))
                .andExpect(jsonPath("$.shop.gstRegistrationType").value("UNREGISTERED"))
                .andExpect(jsonPath("$.shop.invoicePrefix").value("INV"))
                .andExpect(jsonPath("$.shop.onboardingCompleted").value(false))
                .andReturn().getResponse().getContentAsString();

        JsonNode regNode = mapper.readTree(regJson);
        String ownerToken = regNode.get("token").asText();
        UUID ownerId = UUID.fromString(regNode.get("user").get("id").asText());

        // Duplicate phone -> 409 DUPLICATE_PHONE
        mvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Other","phone":"%s","password":"password123",
                                 "shopName":"Other Store","stateCode":"27"}
                                """.formatted(ownerPhone)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE_PHONE"));

        // Unknown JSON key (shopId) -> 400 VALIDATION_FAILED
        mvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Other","phone":"9100000099","password":"password123",
                                 "shopName":"Other Store","stateCode":"27","shopId":"%s"}
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        // Login succeeds
        String loginJson = mvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone":"%s","password":"password123"}
                                """.formatted(ownerPhone)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.id").value(ownerId.toString()))
                .andReturn().getResponse().getContentAsString();
        ownerToken = mapper.readTree(loginJson).get("token").asText();
        String ownerBearer = "Bearer " + ownerToken;

        // Me endpoint
        mvc.perform(get("/api/v1/auth/me").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.phone").value(ownerPhone))
                .andExpect(jsonPath("$.shop.invoicePrefix").value("INV"));

        // Update own PIN
        mvc.perform(put("/api/v1/auth/me/pin").header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"pin\":\"4821\"}"))
                .andExpect(status().isNoContent());

        // Create cashier with PIN and credentials
        String staffJson = mvc.perform(post("/api/v1/staff").header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Sunil","role":"CASHIER","pin":"3333",
                                 "phone":"%s","password":"cashier-pass"}
                                """.formatted(cashierPhone)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.role").value("CASHIER"))
                .andExpect(jsonPath("$.hasPin").value(true))
                .andExpect(jsonPath("$.isActive").value(true))
                .andReturn().getResponse().getContentAsString();
        UUID cashierId = UUID.fromString(mapper.readTree(staffJson).get("id").asText());

        // Cannot create another OWNER -> 409 OWNER_PROTECTED
        mvc.perform(post("/api/v1/staff").header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Second Owner","role":"OWNER","pin":"1234",
                                 "phone":null,"password":null}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("OWNER_PROTECTED"));

        // Cannot demote or deactivate OWNER -> 409 OWNER_PROTECTED
        mvc.perform(put("/api/v1/staff/{id}", ownerId).header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Ramesh Sharma","role":"MANAGER","isActive":true,
                                 "phone":null,"password":null}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("OWNER_PROTECTED"));

        mvc.perform(put("/api/v1/staff/{id}", ownerId).header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Ramesh Sharma","role":"OWNER","isActive":false,
                                 "phone":null,"password":null}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("OWNER_PROTECTED"));

        // Switchable list shows active users ordered by name
        mvc.perform(get("/api/v1/staff/switchable").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].fullName").value("Ramesh Sharma"))
                .andExpect(jsonPath("$[1].fullName").value("Sunil"));

        // PIN switch to cashier works
        String switchJson = mvc.perform(post("/api/v1/auth/pin-switch").header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"userId":"%s","pin":"3333"}
                                """.formatted(cashierId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.id").value(cashierId.toString()))
                .andExpect(jsonPath("$.user.role").value("CASHIER"))
                .andReturn().getResponse().getContentAsString();
        String cashierBearer = "Bearer " + mapper.readTree(switchJson).get("token").asText();

        // Cashier gets 403 on /staff and /media/signature
        mvc.perform(get("/api/v1/staff").header(HttpHeaders.AUTHORIZATION, cashierBearer))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(post("/api/v1/media/signature").header(HttpHeaders.AUTHORIZATION, cashierBearer))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        // Cashier can access /staff/switchable
        mvc.perform(get("/api/v1/staff/switchable").header(HttpHeaders.AUTHORIZATION, cashierBearer))
                .andExpect(status().isOk());

        // 4 wrong PINs persist counter (noRollbackFor ApiException); 5th locks for 5 minutes
        for (int attempt = 1; attempt <= 4; attempt++) {
            mvc.perform(post("/api/v1/auth/pin-switch").header(HttpHeaders.AUTHORIZATION, ownerBearer)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"userId":"%s","pin":"0000"}
                                    """.formatted(cashierId)))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("INVALID_PIN"));
            short stored = jdbc.sql("SELECT pin_failed_attempts FROM users WHERE id = :id")
                    .param("id", cashierId).query(Short.class).single();
            assertThat(stored).isEqualTo((short) attempt);
        }

        // 5th wrong PIN -> 429 PIN_LOCKED with lockedUntil
        mvc.perform(post("/api/v1/auth/pin-switch").header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"userId":"%s","pin":"0000"}
                                """.formatted(cashierId)))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("PIN_LOCKED"))
                .andExpect(jsonPath("$.lockedUntil").isNotEmpty());

        // Even the right PIN is rejected while locked
        mvc.perform(post("/api/v1/auth/pin-switch").header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"userId":"%s","pin":"3333"}
                                """.formatted(cashierId)))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("PIN_LOCKED"));

        // Deactivate cashier -> existing token immediately rejected (evicted after commit)
        mvc.perform(put("/api/v1/staff/{id}", cashierId).header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Sunil","role":"CASHIER","isActive":false,
                                 "phone":null,"password":null}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isActive").value(false));

        mvc.perform(get("/api/v1/auth/me").header(HttpHeaders.AUTHORIZATION, cashierBearer))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));

        // Inactive user login returns same INVALID_CREDENTIALS
        mvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone":"%s","password":"cashier-pass"}
                                """.formatted(cashierPhone)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
    }

    @Test
    void loginRateLimitsAfterFiveFailures() throws Exception {
        String phone = "9100000003";
        mvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Rate Owner","phone":"%s","password":"password123",
                                 "shopName":"Rate Shop","stateCode":"27"}
                                """.formatted(phone)))
                .andExpect(status().isCreated());

        for (int i = 0; i < 5; i++) {
            mvc.perform(post("/api/v1/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"phone":"%s","password":"wrong-password"}
                                    """.formatted(phone)))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
        }

        mvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone":"%s","password":"password123"}
                                """.formatted(phone)))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
    }

    @Test
    void demoTokensAreBlockedOnWriteEndpoints() throws Exception {
        UUID demoShopId = jdbc.sql("""
                        INSERT INTO shops (name, shop_type, state_code, config_json, onboarding_completed, is_demo)
                        VALUES ('Auth Demo General', 'GENERAL', '27', '{}'::jsonb, true, true)
                        RETURNING id
                        """)
                .query(UUID.class)
                .single();
        try {
            UUID demoOwnerId = jdbc.sql("""
                            INSERT INTO users (shop_id, full_name, phone, password_hash, role)
                            VALUES (:shopId, 'Demo Owner', '0000000091', '!', 'OWNER')
                            RETURNING id
                            """)
                    .param("shopId", demoShopId)
                    .query(UUID.class)
                    .single();

            String demoBearer = "Bearer " + jwt.issue(demoOwnerId, demoShopId, Role.OWNER, 0, true).token();

            mvc.perform(put("/api/v1/auth/me/pin").header(HttpHeaders.AUTHORIZATION, demoBearer)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"pin\":\"1234\"}"))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("DEMO_RESTRICTED"));

            mvc.perform(post("/api/v1/staff").header(HttpHeaders.AUTHORIZATION, demoBearer)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"fullName":"Demo Staff","role":"CASHIER","pin":"3333",
                                     "phone":null,"password":null}
                                    """))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("DEMO_RESTRICTED"));

            mvc.perform(put("/api/v1/shop").header(HttpHeaders.AUTHORIZATION, demoBearer)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"name":"Changed","phone":null,"addressLine":null,"city":null,
                                     "stateCode":"27","pincode":null,"gstRegistrationType":"UNREGISTERED",
                                     "gstin":null,"upiId":null,"upiPayeeName":null,"invoicePrefix":"INV"}
                                    """))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("DEMO_RESTRICTED"));

            mvc.perform(put("/api/v1/shop/type").header(HttpHeaders.AUTHORIZATION, demoBearer)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"shopType\":\"APPAREL\"}"))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("DEMO_RESTRICTED"));

            mvc.perform(post("/api/v1/media/signature").header(HttpHeaders.AUTHORIZATION, demoBearer))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("DEMO_RESTRICTED"));
        } finally {
            jdbc.sql("DELETE FROM shops WHERE id = :id").param("id", demoShopId).update();
        }
    }
}
