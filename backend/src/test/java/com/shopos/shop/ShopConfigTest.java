package com.shopos.shop;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.AttributeType;
import com.shopos.common.model.ShopType;
import com.shopos.common.model.Unit;
import com.shopos.common.util.FinancialYear;
import com.shopos.shop.dto.ShopConfig;
import com.shopos.support.IntegrationTest;
import java.math.BigDecimal;
import java.time.Clock;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

class ShopConfigTest extends IntegrationTest {
    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper mapper;
    @Autowired
    ConfigPresets presets;
    @Autowired
    ConfigService configService;
    @Autowired
    JdbcClient jdbc;
    @Autowired
    Clock clock;

    @Test
    void presetsMatchPrdFrCfg1() throws Exception {
        String bearer = registerShop("9200000001").bearer();

        String json = mvc.perform(get("/api/v1/shop/presets").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(4))
                .andReturn().getResponse().getContentAsString();

        assertThat(mapper.readTree(json)).hasSize(4);

        ShopConfig grocery = presets.get(ShopType.GROCERY);
        assertThat(grocery.features().trackExpiry()).isTrue();
        assertThat(grocery.features().trackSizeColor()).isFalse();
        assertThat(grocery.features().trackWarranty()).isFalse();
        assertThat(grocery.features().trackSerialNumbers()).isFalse();
        assertThat(grocery.features().allowFractionalQty()).isTrue();
        assertThat(grocery.defaults().unit()).isEqualTo(Unit.NOS);
        assertThat(grocery.defaults().lowStockThreshold()).isEqualByComparingTo("5");
        assertThat(grocery.productAttributes()).extracting(ShopConfig.AttributeDefinition::key)
                .containsExactly("brand", "packSize", "expiryDate");

        ShopConfig apparel = presets.get(ShopType.APPAREL);
        assertThat(apparel.features().trackExpiry()).isFalse();
        assertThat(apparel.features().trackSizeColor()).isTrue();
        assertThat(apparel.features().trackWarranty()).isFalse();
        assertThat(apparel.features().trackSerialNumbers()).isFalse();
        assertThat(apparel.features().allowFractionalQty()).isFalse();
        assertThat(apparel.defaults().lowStockThreshold()).isEqualByComparingTo("3");
        assertThat(apparel.productAttributes()).extracting(ShopConfig.AttributeDefinition::key)
                .containsExactly("brand", "size", "color", "styleCode", "material", "gender");

        ShopConfig electronics = presets.get(ShopType.ELECTRONICS);
        assertThat(electronics.features().trackExpiry()).isFalse();
        assertThat(electronics.features().trackSizeColor()).isFalse();
        assertThat(electronics.features().trackWarranty()).isTrue();
        assertThat(electronics.features().trackSerialNumbers()).isTrue();
        assertThat(electronics.features().allowFractionalQty()).isFalse();
        assertThat(electronics.defaults().lowStockThreshold()).isEqualByComparingTo("3");
        assertThat(electronics.productAttributes()).extracting(ShopConfig.AttributeDefinition::key)
                .containsExactly("brand", "modelNumber", "warrantyMonths", "serialTracked");

        ShopConfig general = presets.get(ShopType.GENERAL);
        assertThat(general.features().allowFractionalQty()).isTrue();
        assertThat(general.defaults().lowStockThreshold()).isEqualByComparingTo("5");
        assertThat(general.productAttributes()).extracting(ShopConfig.AttributeDefinition::key)
                .containsExactly("brand");

        for (ShopType type : ShopType.values()) {
            ShopConfig cfg = presets.get(type);
            assertThat(cfg.defaults().taxRate()).isEqualByComparingTo("0");
            assertThat(cfg.defaults().taxInclusive()).isTrue();
            assertThat(cfg.billing().roundOffToRupee()).isTrue();
            assertThat(cfg.billing().maxCashierDiscountPercent()).isEqualByComparingTo("5");
            assertThat(cfg.billing().allowCashierQuickCreate()).isTrue();
        }
    }

    @Test
    void validateAttributesEnforcesSchemaTypesRequiredAndSelectOptions() {
        ShopConfig config = new ShopConfig(
                1,
                new ShopConfig.Features(true, false, true, true, true),
                List.of(
                        new ShopConfig.AttributeDefinition("brand", "Brand", AttributeType.TEXT, true, null),
                        new ShopConfig.AttributeDefinition("warrantyMonths", "Warranty", AttributeType.NUMBER, false, null),
                        new ShopConfig.AttributeDefinition("expiryDate", "Expiry", AttributeType.DATE, false, null),
                        new ShopConfig.AttributeDefinition("gender", "Gender", AttributeType.SELECT, false,
                                List.of("Men", "Women")),
                        new ShopConfig.AttributeDefinition("serialTracked", "Serial", AttributeType.BOOLEAN, false, null)),
                List.of("General"),
                new ShopConfig.Defaults(Unit.NOS, BigDecimal.ZERO, true, new BigDecimal("5")),
                new ShopConfig.Billing(true, new BigDecimal("5"), true, "Thanks"));

        Map<String, Object> validInput = new HashMap<>();
        validInput.put("brand", "Acme");
        validInput.put("warrantyMonths", 12);
        validInput.put("expiryDate", "2027-01-15");
        validInput.put("gender", "Women");
        validInput.put("serialTracked", true);

        Map<String, Object> cleaned = configService.validateAttributes(validInput, config);
        assertThat(cleaned).containsEntry("brand", "Acme")
                .containsEntry("warrantyMonths", 12)
                .containsEntry("expiryDate", "2027-01-15")
                .containsEntry("gender", "Women")
                .containsEntry("serialTracked", true);

        assertValidationError(() -> configService.validateAttributes(
                Map.of("brand", "Acme", "unknownKey", "x"), config));
        assertValidationError(() -> configService.validateAttributes(Map.of(), config));
        assertValidationError(() -> configService.validateAttributes(
                Map.of("brand", "Acme", "warrantyMonths", -1), config));
        assertValidationError(() -> configService.validateAttributes(
                Map.of("brand", "Acme", "warrantyMonths", "12"), config));
        assertValidationError(() -> configService.validateAttributes(
                Map.of("brand", "Acme", "expiryDate", "15-01-2027"), config));
        assertValidationError(() -> configService.validateAttributes(
                Map.of("brand", "Acme", "gender", "Other"), config));
        assertValidationError(() -> configService.validateAttributes(
                Map.of("brand", "Acme", "serialTracked", "true"), config));
    }

    @Test
    void shopUpdateValidatesGstinAndLocksPrefixAndShopTypeWhenUsed() throws Exception {
        Registered reg = registerShop("9200000002");

        // GSTIN state mismatch -> 400 VALIDATION_FAILED
        mvc.perform(put("/api/v1/shop").header(HttpHeaders.AUTHORIZATION, reg.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"My Shop","phone":"9200000002","addressLine":"12 Main Rd",
                                 "city":"Pune","stateCode":"27","pincode":"411001",
                                 "gstRegistrationType":"REGULAR","gstin":"29ABCDE1234F1Z5",
                                 "upiId":"shop@okbank","upiPayeeName":"My Shop","invoicePrefix":"SHP"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        // Matching GSTIN + stateCode succeeds
        mvc.perform(put("/api/v1/shop").header(HttpHeaders.AUTHORIZATION, reg.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"My Shop","phone":"9200000002","addressLine":"12 Main Rd",
                                 "city":"Pune","stateCode":"27","pincode":"411001",
                                 "gstRegistrationType":"REGULAR","gstin":"27ABCDE1234F1Z5",
                                 "upiId":"shop@okbank","upiPayeeName":"My Shop","invoicePrefix":"SHP"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.invoicePrefix").value("SHP"))
                .andExpect(jsonPath("$.gstRegistrationType").value("REGULAR"));

        // Shop type change succeeds before products exist
        mvc.perform(put("/api/v1/shop/type").header(HttpHeaders.AUTHORIZATION, reg.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"shopType\":\"APPAREL\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.shopType").value("APPAREL"))
                .andExpect(jsonPath("$.configJson.features.trackSizeColor").value(true));

        // Onboarding complete is idempotent
        mvc.perform(post("/api/v1/shop/onboarding/complete").header(HttpHeaders.AUTHORIZATION, reg.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.onboardingCompleted").value(true));

        // Insert a product -> shop type becomes locked
        jdbc.sql("""
                        INSERT INTO products (shop_id, name, selling_price)
                        VALUES (:shopId, 'Test Shirt', 500.00)
                        """)
                .param("shopId", reg.shopId())
                .update();

        mvc.perform(put("/api/v1/shop/type").header(HttpHeaders.AUTHORIZATION, reg.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"shopType\":\"GROCERY\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("SHOP_TYPE_LOCKED"));

        // Insert an invoice in current FY -> invoice prefix becomes locked
        String fy = FinancialYear.of(clock.instant());
        jdbc.sql("""
                        INSERT INTO invoices (
                            shop_id, invoice_number, financial_year, public_token, idempotency_key,
                            request_hash, gst_registration_type_snapshot, created_by,
                            subtotal, taxable_amount, grand_total, payment_mode, paid_amount, payment_details
                        )
                        VALUES (
                            :shopId, :invNo, :fy, 'publictoken123456789012', :idem,
                            :hash, 'REGULAR', :userId,
                            100.00, 100.00, 100.00, 'CASH', 100.00, '{"splits":[{"mode":"CASH","amount":100}]}'::jsonb
                        )
                        """)
                .param("shopId", reg.shopId())
                .param("invNo", "SHP/" + fy + "/000001")
                .param("fy", fy)
                .param("idem", UUID.randomUUID())
                .param("hash", "0".repeat(64))
                .param("userId", reg.ownerId())
                .update();

        mvc.perform(put("/api/v1/shop").header(HttpHeaders.AUTHORIZATION, reg.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"My Shop","phone":"9200000002","addressLine":"12 Main Rd",
                                 "city":"Pune","stateCode":"27","pincode":"411001",
                                 "gstRegistrationType":"REGULAR","gstin":"27ABCDE1234F1Z5",
                                 "upiId":"shop@okbank","upiPayeeName":"My Shop","invoicePrefix":"NEW"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PREFIX_LOCKED"));
    }

    private Registered registerShop(String phone) throws Exception {
        String json = mvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Shop Owner","phone":"%s","password":"password123",
                                 "shopName":"Config Shop","stateCode":"27"}
                                """.formatted(phone)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode root = mapper.readTree(json);
        return new Registered(
                "Bearer " + root.get("token").asText(),
                UUID.fromString(root.get("shop").get("id").asText()),
                UUID.fromString(root.get("user").get("id").asText()));
    }

    private static void assertValidationError(Runnable call) {
        assertThatThrownBy(call::run)
                .isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).code())
                .isEqualTo(ErrorCode.VALIDATION_FAILED);
    }

    private record Registered(String bearer, UUID shopId, UUID ownerId) {}
}
