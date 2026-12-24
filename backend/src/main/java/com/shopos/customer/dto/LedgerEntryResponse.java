package com.shopos.customer.dto;

import com.shopos.common.model.LedgerEntryType;
import com.shopos.common.model.PaymentMode;
import com.shopos.common.model.ReferenceType;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record LedgerEntryResponse(UUID id, UUID customerId, LedgerEntryType entryType, BigDecimal amount,
        BigDecimal balanceAfter, PaymentMode paymentMode, ReferenceType referenceType, UUID referenceId,
        String referenceNumber, String note, UUID createdBy, String createdByName, Instant createdAt) {}
