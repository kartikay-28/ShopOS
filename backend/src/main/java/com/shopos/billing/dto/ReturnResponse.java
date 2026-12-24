package com.shopos.billing.dto;

import com.shopos.common.model.RefundMode;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ReturnResponse(UUID id, UUID invoiceId, String returnNumber, String financialYear,
        RefundMode refundMode, String reason, BigDecimal taxableAmount, BigDecimal cgstAmount,
        BigDecimal sgstAmount, BigDecimal taxAmount, BigDecimal roundOff, BigDecimal refundTotal,
        UUID createdBy, String createdByName, Instant createdAt, List<ReturnItemResponse> items) {}
