package com.shopos.shop.dto;

import com.shopos.common.model.ShopType;

public record ShopPresetResponse(ShopType shopType, ShopConfig configJson) {}
