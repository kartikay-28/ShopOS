package com.shopos.billing.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.shopos.common.model.Unit;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public record InvoiceItemResponse(UUID id, UUID productId, int lineNo, String productNameSnapshot,
        String barcodeSnapshot, String hsnCodeSnapshot, Unit unitSnapshot, BigDecimal quantity,
        BigDecimal unitPrice, BigDecimal mrpSnapshot,
        @JsonInclude(JsonInclude.Include.NON_NULL) BigDecimal costPriceSnapshot,
        BigDecimal taxRate, boolean taxInclusive, BigDecimal grossAmount, BigDecimal lineDiscountAmount,
        BigDecimal billDiscountShare, BigDecimal taxableAmount, BigDecimal cgstAmount, BigDecimal sgstAmount,
        BigDecimal lineTotal, List<String> serialNumbers, BigDecimal returnedQuantity) {}
