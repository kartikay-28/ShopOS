package com.shopos.catalog.dto;

import com.shopos.common.model.Unit;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.Map;

public record ProductCreateRequest(
        @NotBlank @Size(max = 150) String name,
        @Size(max = 40) String sku,
        @Size(max = 64) String barcode,
        @Size(max = 60) String category,
        @NotNull Unit unit,
        @Pattern(regexp = "^\\d{4,8}$") String hsnCode,
        @NotNull @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal sellingPrice,
        @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal mrp,
        @NotNull @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal costPrice,
        @NotNull @DecimalMin("0") @DecimalMax("100") @Digits(integer = 3, fraction = 2) BigDecimal taxRate,
        @NotNull Boolean taxInclusive,
        @NotNull @DecimalMin("0") @Digits(integer = 9, fraction = 3) BigDecimal stockQty,
        @NotNull @DecimalMin("0") @Digits(integer = 9, fraction = 3) BigDecimal lowStockThreshold,
        @NotNull Map<String, Object> attributesJson) {}
