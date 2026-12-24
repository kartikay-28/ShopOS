package com.shopos.billing.dto;

import com.shopos.common.model.Unit;
import java.math.BigDecimal;
import java.util.List;

public record PublicBillItem(int lineNo, String productNameSnapshot, String hsnCodeSnapshot, Unit unitSnapshot,
        BigDecimal quantity, BigDecimal unitPrice, BigDecimal lineDiscountAmount, BigDecimal billDiscountShare,
        BigDecimal taxRate, BigDecimal taxableAmount, BigDecimal cgstAmount, BigDecimal sgstAmount,
        BigDecimal lineTotal, List<String> serialNumbers, BigDecimal returnedQuantity) {}
