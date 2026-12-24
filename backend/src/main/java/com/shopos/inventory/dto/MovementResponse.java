package com.shopos.inventory.dto;

import com.shopos.common.model.MovementType;
import com.shopos.common.model.ReferenceType;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record MovementResponse(UUID id, UUID productId, String productName, MovementType movementType,
        BigDecimal quantityDelta, BigDecimal stockBefore, BigDecimal stockAfter, ReferenceType referenceType,
        UUID referenceId, String note, UUID createdBy, String createdByName, Instant createdAt) {}
