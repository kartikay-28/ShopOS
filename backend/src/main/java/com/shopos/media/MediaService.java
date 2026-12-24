package com.shopos.media;

import com.shopos.common.config.ShopOsProperties;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import com.shopos.media.dto.MediaSignatureResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.HexFormat;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

@Service
public class MediaService {
    private final ShopOsProperties props;
    private final Clock clock;

    public MediaService(ShopOsProperties props, Clock clock) {
        this.props = props;
        this.clock = clock;
    }

    public MediaSignatureResponse generateCloudinarySignature() {
        CurrentUser me = TenantContext.require();
        if (me.demo()) {
            throw new ApiException(ErrorCode.DEMO_RESTRICTED, "Uploads are disabled in demo shops");
        }
        var cloud = props.cloudinary();
        long timestamp = clock.instant().getEpochSecond();
        String publicId = "shopos/%s/products/%s".formatted(me.shopId(), UUID.randomUUID());
        var params = new TreeMap<String, String>();
        params.put("allowed_formats", "webp");
        params.put("public_id", publicId);
        params.put("timestamp", Long.toString(timestamp));
        return new MediaSignatureResponse(
                cloud.cloudName(),
                cloud.apiKey(),
                timestamp,
                publicId,
                "webp",
                sign(params, cloud.apiSecret()),
                "https://api.cloudinary.com/v1_1/%s/image/upload".formatted(cloud.cloudName()));
    }

    static String sign(SortedMap<String, String> params, String apiSecret) {
        String toSign = params.entrySet().stream()
                .map(e -> e.getKey() + "=" + e.getValue())
                .collect(Collectors.joining("&")) + apiSecret;
        try {
            return HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-1").digest(toSign.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
