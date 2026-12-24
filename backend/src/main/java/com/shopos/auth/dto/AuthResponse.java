package com.shopos.auth.dto;

import com.shopos.shop.dto.ShopResponse;
import java.time.Instant;

public record AuthResponse(String token, Instant expiresAt, UserResponse user, ShopResponse shop) {}
