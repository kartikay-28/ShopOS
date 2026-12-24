package com.shopos.inventory.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record StockChangeResponse(UUID movementId, UUID productId, String productName,
        BigDecimal stockBefore, BigDecimal stockAfter, BigDecimal quantityDelta, Instant createdAt) {}
