package com.shopos.catalog.dto;

import com.shopos.common.model.Unit;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record QuickProductRequest(
        @NotBlank @Size(max = 150) String name,
        @Size(max = 64) String barcode,
        @NotNull Unit unit,
        @NotNull @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal sellingPrice,
        @NotNull @DecimalMin("0") @DecimalMax("100") BigDecimal taxRate,
        @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 9, fraction = 3) BigDecimal stockQty) {}
