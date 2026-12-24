package com.shopos.common.config;

import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("shopos")
public record ShopOsProperties(Jwt jwt, Cloudinary cloudinary, Cors cors, String publicAppUrl, Demo demo) {
    public record Jwt(String secret, Duration ttl, Duration demoTtl) {}
    public record Cloudinary(String cloudName, String apiKey, String apiSecret) {}
    public record Cors(List<String> allowedOrigins) {}
    public record Demo(boolean enabled) {}
}
