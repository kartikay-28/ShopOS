package com.shopos.billing.dto;

import com.shopos.common.model.Unit;
import java.math.BigDecimal;
import java.util.UUID;

public record PreviewItemResponse(int lineNo, UUID productId, String productNameSnapshot, Unit unitSnapshot,
        BigDecimal quantity, BigDecimal unitPrice, BigDecimal grossAmount, BigDecimal lineDiscountAmount,
        BigDecimal billDiscountShare, BigDecimal taxRate, boolean taxInclusive, BigDecimal taxableAmount,
        BigDecimal cgstAmount, BigDecimal sgstAmount, BigDecimal lineTotal) {}
