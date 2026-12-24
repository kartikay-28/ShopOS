package com.shopos.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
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
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

class ProductApiTest extends IntegrationTest {
    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper mapper;
    @Autowired
    TestFixtures fixtures;
    @Autowired
    JwtService jwt;
    @Autowired
    JdbcClient jdbc;

    @Test
    void createSearchDeltaCatalogRoleCostHidingAndImportContracts() throws Exception {
        var tenant = fixtures.tenant("9300000001");
        String ownerBearer = "Bearer " + jwt.issue(
                tenant.owner().userId(), tenant.owner().shopId(), tenant.owner().role(), 0, false).token();
        String cashierBearer = "Bearer " + tenant.cashierToken();

        // Create product with stock -> writes OPENING movement and returns expected fields
        String createdJson = mvc.perform(post("/api/v1/products")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Whole Wheat Atta 5kg","sku":"ATTA-5","barcode":"0200100000012",
                                 "category":"Staples","unit":"PAC","hsnCode":"1101","sellingPrice":265.00,
                                 "mrp":280.00,"costPrice":230.00,"taxRate":5.00,"taxInclusive":true,
                                 "stockQty":40,"lowStockThreshold":8,"attributesJson":{"brand":"Demo"}}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.barcode").value("200100000012"))
                .andExpect(jsonPath("$.barcodeSource").value("MANUFACTURER"))
                .andExpect(jsonPath("$.costPrice").value(230.00))
                .andExpect(jsonPath("$.isActive").value(true))
                .andExpect(jsonPath("$.attributesJson.brand").value("Demo"))
                .andExpect(jsonPath("$.stockQty").value(40))
                .andReturn().getResponse().getContentAsString();

        UUID attaId = UUID.fromString(mapper.readTree(createdJson).get("id").asText());

        long openingCount = jdbc.sql("""
                        SELECT count(*) FROM inventory_movements
                        WHERE shop_id = :shopId AND product_id = :productId AND movement_type = 'OPENING'
                        """)
                .param("shopId", tenant.owner().shopId())
                .param("productId", attaId)
                .query(Long.class)
                .single();
        assertThat(openingCount).isEqualTo(1L);

        // Duplicate barcode -> 409 DUPLICATE_BARCODE with existing productId
        mvc.perform(post("/api/v1/products")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Other Atta","sku":"ATTA-OTHER","barcode":"200100000012",
                                 "category":"Staples","unit":"PAC","hsnCode":"1101","sellingPrice":265.00,
                                 "mrp":280.00,"costPrice":230.00,"taxRate":5.00,"taxInclusive":true,
                                 "stockQty":5,"lowStockThreshold":2,"attributesJson":{}}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE_BARCODE"))
                .andExpect(jsonPath("$.productId").value(attaId.toString()));

        // Duplicate SKU (case-insensitive) -> 409 DUPLICATE_SKU
        mvc.perform(post("/api/v1/products")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Other Atta","sku":"atta-5","barcode":null,
                                 "category":"Staples","unit":"PAC","hsnCode":"1101","sellingPrice":265.00,
                                 "mrp":280.00,"costPrice":230.00,"taxRate":5.00,"taxInclusive":true,
                                 "stockQty":5,"lowStockThreshold":2,"attributesJson":{}}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE_SKU"));

        // pg_trgm typo search finds "Whole Wheat Atta 5kg"
        mvc.perform(get("/api/v1/products/search")
                        .param("q", "Attaa")
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(attaId.toString()))
                .andExpect(jsonPath("$[0].name").value("Whole Wheat Atta 5kg"))
                .andExpect(jsonPath("$[0].costPrice").doesNotExist());

        // Cashier JSON never includes costPrice key
        String cashierCatalog = mvc.perform(get("/api/v1/products/catalog")
                        .header(HttpHeaders.AUTHORIZATION, cashierBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.products[0].costPrice").doesNotExist())
                .andExpect(jsonPath("$.products[0].isActive").value(true))
                .andReturn().getResponse().getContentAsString();
        JsonNode catalogNode = mapper.readTree(cashierCatalog);
        assertThat(catalogNode.get("products").get(0).has("costPrice")).isFalse();
        Instant serverTime = Instant.parse(catalogNode.get("serverTime").asText());

        // PUT /products/{id} with stockQty is rejected (400)
        mvc.perform(put("/api/v1/products/{id}", attaId)
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Whole Wheat Atta 5kg","sku":"ATTA-5","barcode":"200100000012",
                                 "category":"Staples","unit":"PAC","hsnCode":"1101","sellingPrice":265.00,
                                 "mrp":280.00,"costPrice":230.00,"taxRate":5.00,"taxInclusive":true,
                                 "stockQty":99,"lowStockThreshold":8,"attributesJson":{}}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        // Deactivate and verify delta catalog returns the deactivated row
        mvc.perform(delete("/api/v1/products/{id}", attaId)
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isNoContent());

        mvc.perform(get("/api/v1/products/catalog")
                        .param("updatedSince", serverTime.minusSeconds(60).toString())
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.products[?(@.id=='" + attaId + "')].isActive", contains(false)));

        // Import dryRun writes nothing
        mvc.perform(post("/api/v1/products/import")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"dryRun":true,"rows":[
                                  {"name":"Toor Dal 1kg","barcode":"2001000000029","sku":null,"category":"Pulses",
                                   "unit":"PAC","hsnCode":"0713","sellingPrice":165,"mrp":180,"costPrice":142,
                                   "taxRate":5,"taxInclusive":true,"stockQty":30,"lowStockThreshold":6,
                                   "attributesJson":{"brand":"Demo"}}
                                ]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dryRun").value(true))
                .andExpect(jsonPath("$.validRows").value(1))
                .andExpect(jsonPath("$.createdCount").value(0));

        assertThat(jdbc.sql("SELECT count(*) FROM products WHERE shop_id = :shopId AND name = 'Toor Dal 1kg'")
                .param("shopId", tenant.owner().shopId()).query(Long.class).single()).isZero();

        // Import commit with one bad row writes nothing (all-or-nothing)
        mvc.perform(post("/api/v1/products/import")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"dryRun":false,"rows":[
                                  {"name":"Toor Dal 1kg","barcode":"2001000000029","sku":null,"category":"Pulses",
                                   "unit":"PAC","hsnCode":"0713","sellingPrice":165,"mrp":180,"costPrice":142,
                                   "taxRate":5,"taxInclusive":true,"stockQty":30,"lowStockThreshold":6,
                                   "attributesJson":{"brand":"Demo"}},
                                  {"name":"","barcode":null,"sku":null,"category":null,"unit":null,
                                   "hsnCode":null,"sellingPrice":null,"mrp":null,"costPrice":null,"taxRate":null,
                                   "taxInclusive":null,"stockQty":null,"lowStockThreshold":null,"attributesJson":{}}
                                ]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.validRows").value(1))
                .andExpect(jsonPath("$.createdCount").value(0))
                .andExpect(jsonPath("$.errors.length()").value(2));

        assertThat(jdbc.sql("SELECT count(*) FROM products WHERE shop_id = :shopId AND name = 'Toor Dal 1kg'")
                .param("shopId", tenant.owner().shopId()).query(Long.class).single()).isZero();

        // Valid import commit creates products and OPENING (IMPORT) movements -> 201
        mvc.perform(post("/api/v1/products/import")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"dryRun":false,"rows":[
                                  {"name":"Toor Dal 1kg","barcode":null,"sku":null,"category":"Pulses",
                                   "unit":"PAC","hsnCode":"0713","sellingPrice":165,"mrp":180,"costPrice":142,
                                   "taxRate":5,"taxInclusive":true,"stockQty":30,"lowStockThreshold":6,
                                   "attributesJson":{"brand":"Demo"}}
                                ]}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.createdCount").value(1))
                .andExpect(jsonPath("$.errors").isEmpty());

        UUID dalId = jdbc.sql("SELECT id FROM products WHERE shop_id = :shopId AND name = 'Toor Dal 1kg'")
                .param("shopId", tenant.owner().shopId()).query(UUID.class).single();

        // Assign internal barcode
        mvc.perform(post("/api/v1/products/{id}/barcode", dalId)
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.barcode").value("SHP-000001"))
                .andExpect(jsonPath("$.barcodeSource").value("INTERNAL"));

        // Null row in import -> 400 VALIDATION_FAILED
        mvc.perform(post("/api/v1/products/import")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dryRun\":true,\"rows\":[null]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        // Fractional stock cannot switch to a whole-number unit on update -> 400
        String looseJson = mvc.perform(post("/api/v1/products")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Loose Jaggery","sku":null,"barcode":null,"category":"Staples",
                                 "unit":"KGS","hsnCode":"1701","sellingPrice":70.00,"mrp":null,
                                 "costPrice":54.00,"taxRate":0,"taxInclusive":true,
                                 "stockQty":1.500,"lowStockThreshold":1.000,"attributesJson":{}}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID looseId = UUID.fromString(mapper.readTree(looseJson).get("id").asText());

        mvc.perform(put("/api/v1/products/{id}", looseId)
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Loose Jaggery","sku":null,"barcode":null,"category":"Staples",
                                 "unit":"NOS","hsnCode":"1701","sellingPrice":70.00,"mrp":null,
                                 "costPrice":54.00,"taxRate":0,"taxInclusive":true,
                                 "lowStockThreshold":1,"attributesJson":{}}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }
}
