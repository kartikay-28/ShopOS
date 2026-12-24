package com.shopos.demo.dto;

import com.shopos.common.model.ShopType;
import jakarta.validation.constraints.NotNull;

public record DemoLoginRequest(@NotNull ShopType shopType) {}
