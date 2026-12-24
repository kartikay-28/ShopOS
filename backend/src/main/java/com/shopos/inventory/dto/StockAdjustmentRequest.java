package com.shopos.inventory.dto;

import com.shopos.common.model.MovementType;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

public record StockAdjustmentRequest(
        @NotNull UUID productId,
        @NotNull @DecimalMin("0") @Digits(integer = 9, fraction = 3) BigDecimal newStockQty,
        @NotNull @DecimalMin("0") @Digits(integer = 9, fraction = 3) BigDecimal expectedStockQty,
        @NotNull MovementType movementType,
        @Size(max = 200) String note) {}
