package com.shopos.billing.dto;

import java.math.BigDecimal;
import java.util.List;

public record InvoicePreviewResponse(List<PreviewItemResponse> items, BigDecimal subtotal,
        BigDecimal lineDiscountTotal, BigDecimal billDiscountAmount, BigDecimal taxableAmount,
        BigDecimal cgstAmount, BigDecimal sgstAmount, BigDecimal taxAmount, BigDecimal roundOff,
        BigDecimal grandTotal) {}
