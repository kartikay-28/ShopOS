package com.shopos.billing.dto;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public record ReturnItemResponse(UUID id, UUID invoiceItemId, UUID productId, String productNameSnapshot,
        BigDecimal quantity, boolean restocked, BigDecimal taxableAmount, BigDecimal cgstAmount,
        BigDecimal sgstAmount, BigDecimal lineTotal, List<String> serialNumbers) {}
