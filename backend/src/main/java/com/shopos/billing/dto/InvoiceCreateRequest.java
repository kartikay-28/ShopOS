package com.shopos.billing.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public record InvoiceCreateRequest(
        @NotNull UUID idempotencyKey,
        @NotNull @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal expectedGrandTotal,
        UUID customerId,
        @NotEmpty @Size(max = 100) List<@Valid CartItemRequest> items,
        @Valid BillDiscountRequest billDiscount,
        @NotNull @Valid PaymentDetails paymentDetails) {}
