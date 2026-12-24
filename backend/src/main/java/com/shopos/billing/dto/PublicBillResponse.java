package com.shopos.billing.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.model.InvoiceStatus;
import com.shopos.common.model.PaymentMode;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public record PublicBillResponse(PublicShop shop, String invoiceNumber, Instant createdAt,
        GstRegistrationType gstRegistrationTypeSnapshot, String customerNameSnapshot, String customerPhoneMasked,
        List<PublicBillItem> items, BigDecimal subtotal, BigDecimal lineDiscountTotal,
        BigDecimal billDiscountAmount, BigDecimal taxableAmount, BigDecimal cgstAmount, BigDecimal sgstAmount,
        BigDecimal taxAmount, BigDecimal roundOff, BigDecimal grandTotal, PaymentMode paymentMode,
        BigDecimal paidAmount, BigDecimal creditAmount, List<PublicPayment> payments, InvoiceStatus status,
        List<PublicReturn> returns, @JsonProperty("isDemo") boolean isDemo) {}
