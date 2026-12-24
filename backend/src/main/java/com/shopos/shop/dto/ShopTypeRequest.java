package com.shopos.shop.dto;

import com.shopos.common.model.ShopType;
import jakarta.validation.constraints.NotNull;

public record ShopTypeRequest(@NotNull ShopType shopType) {}
