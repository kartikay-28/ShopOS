package com.shopos.auth.dto;

import com.shopos.shop.dto.ShopResponse;

public record MeResponse(UserResponse user, ShopResponse shop) {}
