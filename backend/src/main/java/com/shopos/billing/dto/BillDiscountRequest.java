package com.shopos.billing.dto;

import com.shopos.common.model.DiscountType;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

public record BillDiscountRequest(
        @NotNull DiscountType type,
        @NotNull @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal value) {}
