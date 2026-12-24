package com.shopos.shop.dto;

import com.shopos.common.model.AttributeType;
import com.shopos.common.model.Unit;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;

public record ShopConfig(
        int schemaVersion,
        @NotNull @Valid Features features,
        @NotNull @Size(max = 15) List<@Valid AttributeDefinition> productAttributes,
        @NotNull @Size(max = 50) List<@NotBlank @Size(max = 60) String> categories,
        @NotNull @Valid Defaults defaults,
        @NotNull @Valid Billing billing) {

    public record Features(boolean trackExpiry, boolean trackSizeColor, boolean trackWarranty,
            boolean trackSerialNumbers, boolean allowFractionalQty) {}

    public record AttributeDefinition(
            @NotNull @Pattern(regexp = "^[a-z][a-zA-Z0-9]{0,29}$") String key,
            @NotBlank @Size(max = 40) String label,
            @NotNull AttributeType type,
            boolean required,
            List<@NotBlank String> options) {}

    public record Defaults(@NotNull Unit unit,
            @NotNull @DecimalMin("0") @DecimalMax("100") BigDecimal taxRate,
            boolean taxInclusive,
            @NotNull @DecimalMin("0") BigDecimal lowStockThreshold) {}

    public record Billing(boolean roundOffToRupee,
            @NotNull @DecimalMin("0") @DecimalMax("100") BigDecimal maxCashierDiscountPercent,
            boolean allowCashierQuickCreate,
            @Size(max = 200) String receiptFooter) {}
}
