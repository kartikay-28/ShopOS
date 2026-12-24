package com.shopos.customer.dto;

import com.shopos.common.model.PaymentMode;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

public record UdhaarPaymentRequest(
        @NotNull UUID idempotencyKey,
        @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 10, fraction = 2) BigDecimal amount,
        @NotNull PaymentMode paymentMode,
        @Size(max = 200) String note) {}
