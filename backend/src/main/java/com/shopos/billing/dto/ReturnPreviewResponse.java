package com.shopos.billing.dto;

import java.math.BigDecimal;
import java.util.List;

public record ReturnPreviewResponse(BigDecimal taxableAmount, BigDecimal cgstAmount, BigDecimal sgstAmount,
        BigDecimal taxAmount, BigDecimal roundOff, BigDecimal refundTotal, List<ReturnItemResponse> items) {}
