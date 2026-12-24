package com.shopos.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.shopos.common.config.ShopOsProperties;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.Role;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.List;
import java.util.TreeMap;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class MediaSignatureTest {
    private static final String TEST_SECRET = "shopos-secret";

    @Test
    void signsSortedParametersWithSha1LowercaseHex() throws Exception {
        var params = new TreeMap<String, String>();
        params.put("timestamp", "1750000000");
        params.put("public_id", "shopos/demo/p1");
        params.put("allowed_formats", "webp");

        String canonical = "allowed_formats=webp&public_id=shopos/demo/p1&timestamp=1750000000" + TEST_SECRET;
        String expected = HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-1").digest(canonical.getBytes(StandardCharsets.UTF_8)));

        String actual = MediaService.sign(params, TEST_SECRET);
        assertThat(actual).isEqualTo(expected);
        assertThat(actual).matches("^[0-9a-f]{40}$");
    }

    @Test
    void generateSignatureIncludesShopPathAndNeverExposesSecret() {
        var props = new ShopOsProperties(
                new ShopOsProperties.Jwt("dGVzdC1vbmx5LXNlY3JldC10ZXN0LW9ubHktc2VjcmV0LTAx",
                        Duration.ofHours(12), Duration.ofHours(2)),
                new ShopOsProperties.Cloudinary("shopos-cloud", "shopos-key", TEST_SECRET),
                new ShopOsProperties.Cors(List.of("http://localhost:5173")),
                "http://localhost:5173",
                new ShopOsProperties.Demo(false));
        Clock fixed = Clock.fixed(Instant.ofEpochSecond(1750000000L), ZoneOffset.UTC);
        var service = new MediaService(props, fixed);

        UUID shopId = UUID.fromString("11111111-2222-3333-4444-555555555555");
        var owner = new CurrentUser(UUID.randomUUID(), shopId, Role.OWNER, false);

        var response = TenantContext.runAs(owner, service::generateCloudinarySignature);

        assertThat(response.cloudName()).isEqualTo("shopos-cloud");
        assertThat(response.apiKey()).isEqualTo("shopos-key");
        assertThat(response.timestamp()).isEqualTo(1750000000L);
        assertThat(response.allowedFormats()).isEqualTo("webp");
        assertThat(response.publicId()).startsWith("shopos/" + shopId + "/products/");
        assertThat(response.uploadUrl()).isEqualTo("https://api.cloudinary.com/v1_1/shopos-cloud/image/upload");
        assertThat(response.signature()).matches("^[0-9a-f]{40}$");

        var expectedParams = new TreeMap<String, String>();
        expectedParams.put("allowed_formats", "webp");
        expectedParams.put("public_id", response.publicId());
        expectedParams.put("timestamp", "1750000000");
        assertThat(response.signature()).isEqualTo(MediaService.sign(expectedParams, TEST_SECRET));
    }

    @Test
    void rejectsDemoShops() {
        var props = new ShopOsProperties(
                new ShopOsProperties.Jwt("dGVzdC1vbmx5LXNlY3JldC10ZXN0LW9ubHktc2VjcmV0LTAx",
                        Duration.ofHours(12), Duration.ofHours(2)),
                new ShopOsProperties.Cloudinary("shopos-cloud", "shopos-key", TEST_SECRET),
                new ShopOsProperties.Cors(List.of("http://localhost:5173")),
                "http://localhost:5173",
                new ShopOsProperties.Demo(true));
        var service = new MediaService(props, Clock.systemUTC());
        var demoOwner = new CurrentUser(UUID.randomUUID(), UUID.randomUUID(), Role.OWNER, true);

        assertThatThrownBy(() -> TenantContext.runAs(demoOwner, service::generateCloudinarySignature))
                .isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).code())
                .isEqualTo(ErrorCode.DEMO_RESTRICTED);
    }
}
