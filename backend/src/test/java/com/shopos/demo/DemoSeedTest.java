package com.shopos.demo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.shopos.common.config.ShopOsProperties;
import com.shopos.common.model.ShopType;
import com.shopos.support.IntegrationTest;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@TestPropertySource(properties = "DEMO_ENABLED=true")
class DemoSeedTest extends IntegrationTest {
    @Autowired
    DemoSeederService seeder;
    @Autowired
    JdbcClient jdbc;
    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper mapper;
    @Autowired
    ShopOsProperties props;

    @Test
    void seedsAllThreeDemoShopsSupportsRepeatedResetsAndIssuesTwoHourRestrictedTokens() throws Exception {
        for (ShopType type : List.of(ShopType.GROCERY, ShopType.APPAREL, ShopType.ELECTRONICS)) {
            UUID shopId = jdbc.sql("SELECT id FROM shops WHERE is_demo AND shop_type = :type")
                    .param("type", type.name())
                    .query(UUID.class)
                    .single();
            assertCounts(shopId);
        }

        // Wipe and repopulate twice consecutively succeeds
        UUID groceryShopId = jdbc.sql("SELECT id FROM shops WHERE is_demo AND shop_type = 'GROCERY'")
                .query(UUID.class).single();
        seeder.reset(ShopType.GROCERY);
        seeder.reset(ShopType.GROCERY);
        assertCounts(groceryShopId);

        // Demo login issues 2h JWT and media signature returns 403 DEMO_RESTRICTED
        String loginJson = mvc.perform(post("/api/v1/auth/demo-login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"shopType\":\"GROCERY\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.shop.isDemo").value(true))
                .andReturn().getResponse().getContentAsString();
        String token = mapper.readTree(loginJson).get("token").asText();

        var claims = Jwts.parser()
                .verifyWith(Keys.hmacShaKeyFor(Decoders.BASE64.decode(props.jwt().secret())))
                .build()
                .parseSignedClaims(token)
                .getPayload();
        long ttlSeconds = (claims.getExpiration().getTime() - claims.getIssuedAt().getTime()) / 1000L;
        assertThat(ttlSeconds).isEqualTo(7200L);
        assertThat(claims.get("demo", Boolean.class)).isTrue();

        mvc.perform(post("/api/v1/media/signature")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("DEMO_RESTRICTED"));

        // GENERAL is not a demo shop -> 404
        mvc.perform(post("/api/v1/auth/demo-login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"shopType\":\"GENERAL\"}"))
                .andExpect(status().isNotFound());
    }

    private void assertCounts(UUID shopId) {
        assertThat(count("products", shopId)).isEqualTo(12L);
        assertThat(count("users", shopId)).isEqualTo(3L);
        assertThat(count("customers", shopId)).isEqualTo(3L);
        assertThat(count("invoices", shopId)).isEqualTo(14L);
    }

    private long count(String table, UUID shopId) {
        return jdbc.sql("SELECT count(*) FROM " + table + " WHERE shop_id = :shopId")
                .param("shopId", shopId)
                .query(Long.class)
                .single();
    }
}
