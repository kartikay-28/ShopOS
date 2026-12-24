package com.shopos.analytics.dto;

import java.math.BigDecimal;
import java.util.UUID;

public record TopProduct(UUID productId, String productName, BigDecimal quantity, BigDecimal netSales) {}
