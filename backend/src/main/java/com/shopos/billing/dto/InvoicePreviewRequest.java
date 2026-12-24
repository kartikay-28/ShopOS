package com.shopos.billing.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

public record InvoicePreviewRequest(
        @NotEmpty @Size(max = 100) List<@Valid CartItemRequest> items,
        @Valid BillDiscountRequest billDiscount,
        UUID customerId) {}
