package com.shopos.auth;

import com.shopos.auth.dto.AuthResponse;
import com.shopos.auth.dto.LoginRequest;
import com.shopos.auth.dto.MeResponse;
import com.shopos.auth.dto.PinSwitchRequest;
import com.shopos.auth.dto.PinUpdateRequest;
import com.shopos.auth.dto.RegisterRequest;
import com.shopos.auth.dto.UserResponse;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.model.Role;
import com.shopos.common.model.ShopType;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.JwtService;
import com.shopos.common.security.RateLimiter;
import com.shopos.common.security.TenantContext;
import com.shopos.shop.ConfigPresets;
import com.shopos.shop.Shop;
import com.shopos.shop.ShopRepository;
import com.shopos.shop.ShopService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {
    private static final int MAX_LOGIN_FAILURES = 5;
    private static final Duration LOGIN_WINDOW = Duration.ofMinutes(15);
    private static final int MAX_PIN_FAILURES = 5;
    private static final Duration PIN_LOCK_DURATION = Duration.ofMinutes(5);

    private final UserRepository users;
    private final ShopRepository shops;
    private final ConfigPresets presets;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final RateLimiter rateLimiter;
    private final JdbcClient jdbc;
    private final Clock clock;

    public AuthService(UserRepository users, ShopRepository shops, ConfigPresets presets,
                       PasswordEncoder passwordEncoder, JwtService jwtService, RateLimiter rateLimiter,
                       JdbcClient jdbc, Clock clock) {
        this.users = users;
        this.shops = shops;
        this.presets = presets;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.rateLimiter = rateLimiter;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        if (users.existsByPhone(request.phone())) {
            throw new ApiException(ErrorCode.DUPLICATE_PHONE, "Phone number is already registered");
        }

        Instant now = clock.instant();
        var shop = new Shop();
        shop.setName(request.shopName().strip());
        shop.setShopType(ShopType.GENERAL);
        shop.setStateCode(request.stateCode());
        shop.setGstRegistrationType(GstRegistrationType.UNREGISTERED);
        shop.setInvoicePrefix("INV");
        shop.setConfigJson(presets.get(ShopType.GENERAL));
        shop.setOnboardingCompleted(false);
        shop.setDemo(false);
        shop.setCreatedAt(now);
        shop.setUpdatedAt(now);
        shops.saveAndFlush(shop);

        var owner = new User();
        owner.setShopId(shop.getId());
        owner.setFullName(request.fullName().strip());
        owner.setPhone(request.phone());
        owner.setPasswordHash(passwordEncoder.encode(request.password()));
        owner.setRole(Role.OWNER);
        owner.setActive(true);
        owner.setTokenVersion(0);
        owner.setLastLoginAt(now);
        owner.setCreatedAt(now);
        owner.setUpdatedAt(now);
        users.saveAndFlush(owner);

        return issueFor(owner, shop, false);
    }

    @Transactional
    public AuthResponse login(LoginRequest request) {
        String rateKey = "login:" + request.phone();
        rateLimiter.check(rateKey, MAX_LOGIN_FAILURES, LOGIN_WINDOW);

        User user = users.findByPhone(request.phone()).orElse(null);
        if (user == null || !user.isActive() || user.getPasswordHash() == null
                || !passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            rateLimiter.hit(rateKey, LOGIN_WINDOW);
            throw new ApiException(ErrorCode.INVALID_CREDENTIALS, "Invalid phone number or password");
        }

        rateLimiter.reset(rateKey);
        user.setLastLoginAt(clock.instant());
        users.flush();

        Shop shop = shops.findById(user.getShopId()).orElseThrow(() -> ApiException.notFound("Shop"));
        return issueFor(user, shop, shop.isDemo());
    }

    @Transactional(noRollbackFor = ApiException.class)
    public AuthResponse pinSwitch(PinSwitchRequest request) {
        CurrentUser me = TenantContext.require();
        UUID lockedId = jdbc.sql("""
                SELECT id FROM users
                WHERE id = :id AND shop_id = :shopId
                FOR NO KEY UPDATE
                """)
                .param("id", request.userId())
                .param("shopId", me.shopId())
                .query(UUID.class)
                .optional()
                .orElseThrow(() -> ApiException.notFound("User"));

        User target = users.findByIdAndShopId(lockedId, me.shopId())
                .orElseThrow(() -> ApiException.notFound("User"));
        if (!target.isActive()) {
            throw ApiException.notFound("User");
        }

        Instant now = clock.instant();
        if (target.getPinLockedUntil() != null && target.getPinLockedUntil().isAfter(now)) {
            throw new ApiException(ErrorCode.PIN_LOCKED, "Too many wrong PINs",
                    Map.of("lockedUntil", target.getPinLockedUntil()));
        }

        if (target.getPinHash() == null || !passwordEncoder.matches(request.pin(), target.getPinHash())) {
            short attempts = (short) (target.getPinFailedAttempts() + 1);
            if (attempts >= MAX_PIN_FAILURES) {
                Instant lockedUntil = now.plus(PIN_LOCK_DURATION);
                target.setPinLockedUntil(lockedUntil);
                target.setPinFailedAttempts((short) 0);
                users.flush();
                throw new ApiException(ErrorCode.PIN_LOCKED, "Too many wrong PINs",
                        Map.of("lockedUntil", lockedUntil));
            }
            target.setPinFailedAttempts(attempts);
            users.flush();
            throw new ApiException(ErrorCode.INVALID_PIN, "Invalid PIN");
        }

        target.setPinFailedAttempts((short) 0);
        target.setPinLockedUntil(null);
        target.setLastLoginAt(now);
        users.flush();

        Shop shop = shops.findById(me.shopId()).orElseThrow(() -> ApiException.notFound("Shop"));
        return issueFor(target, shop, me.demo());
    }

    @Transactional(readOnly = true)
    public MeResponse me() {
        CurrentUser me = TenantContext.require();
        User user = users.findByIdAndShopId(me.userId(), me.shopId())
                .orElseThrow(() -> ApiException.notFound("User"));
        Shop shop = shops.findById(me.shopId()).orElseThrow(() -> ApiException.notFound("Shop"));
        return new MeResponse(toUserResponse(user), ShopService.toResponse(shop));
    }

    @Transactional
    public void updateOwnPin(PinUpdateRequest request) {
        CurrentUser me = TenantContext.require();
        if (me.demo()) {
            throw new ApiException(ErrorCode.DEMO_RESTRICTED, "PIN cannot be changed in demo shops");
        }
        User user = users.findByIdAndShopId(me.userId(), me.shopId())
                .orElseThrow(() -> ApiException.notFound("User"));
        user.setPinHash(passwordEncoder.encode(request.pin()));
        user.setPinFailedAttempts((short) 0);
        user.setPinLockedUntil(null);
        users.flush();
    }

    public AuthResponse issueFor(User user, Shop shop, boolean demo) {
        JwtService.IssuedToken issued = jwtService.issue(
                user.getId(), shop.getId(), user.getRole(), user.getTokenVersion(), demo);
        return new AuthResponse(issued.token(), issued.expiresAt(), toUserResponse(user),
                ShopService.toResponse(shop));
    }

    public static UserResponse toUserResponse(User user) {
        return new UserResponse(
                user.getId(),
                user.getFullName(),
                user.getPhone(),
                user.getRole(),
                user.isActive(),
                user.getPinHash() != null,
                user.getLastLoginAt(),
                user.getCreatedAt());
    }
}
