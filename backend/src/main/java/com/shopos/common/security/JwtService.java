package com.shopos.common.security;

import com.shopos.common.config.ShopOsProperties;
import com.shopos.common.model.Role;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.stereotype.Service;

@Service
public class JwtService {
    public record Claims(UUID userId, UUID shopId, Role role, int tokenVersion, boolean demo) {}
    public record IssuedToken(String token, Instant expiresAt) {}

    private final SecretKey key;
    private final Duration ttl;
    private final Duration demoTtl;
    private final Clock clock;

    public JwtService(ShopOsProperties props, Clock clock) {
        this.key = Keys.hmacShaKeyFor(Decoders.BASE64.decode(props.jwt().secret())); // fails if < 32 bytes
        this.ttl = props.jwt().ttl();
        this.demoTtl = props.jwt().demoTtl();
        this.clock = clock;
    }

    public IssuedToken issue(UUID userId, UUID shopId, Role role, int tokenVersion, boolean demo) {
        Instant now = clock.instant().truncatedTo(ChronoUnit.SECONDS);
        Instant expiresAt = now.plus(demo ? demoTtl : ttl);
        String token = Jwts.builder()
                .subject(userId.toString())
                .claim("userId", userId.toString())
                .claim("shopId", shopId.toString())
                .claim("role", role.name())
                .claim("tv", tokenVersion)
                .claim("demo", demo)
                .issuedAt(Date.from(now))
                .expiration(Date.from(expiresAt))
                .signWith(key, Jwts.SIG.HS256)
                .compact();
        return new IssuedToken(token, expiresAt);
    }

    /** Throws io.jsonwebtoken.JwtException on a bad or expired token. */
    public Claims parse(String token) {
        var body = Jwts.parser()
                .verifyWith(key)
                .clock(() -> Date.from(clock.instant()))
                .build()
                .parseSignedClaims(token)
                .getPayload();
        return new Claims(
                UUID.fromString(body.get("userId", String.class)),
                UUID.fromString(body.get("shopId", String.class)),
                Role.valueOf(body.get("role", String.class)),
                body.get("tv", Integer.class),
                Boolean.TRUE.equals(body.get("demo", Boolean.class)));
    }
}
