package com.shopos.customer.dto;

import com.shopos.common.model.LedgerEntryType;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

public record LedgerAdjustmentRequest(
        @NotNull UUID idempotencyKey,
        @NotNull LedgerEntryType entryType,
        @NotNull @Digits(integer = 10, fraction = 2) BigDecimal amount,
        @NotBlank @Size(max = 200) String note) {}
