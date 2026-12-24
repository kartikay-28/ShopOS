package com.shopos.billing.dto;

import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.model.InvoiceStatus;
import com.shopos.common.model.PaymentMode;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record InvoiceResponse(UUID id, String invoiceNumber, String financialYear, String publicToken,
        String publicUrl, UUID idempotencyKey, UUID customerId, String customerNameSnapshot,
        String customerPhoneSnapshot, String customerGstinSnapshot,
        GstRegistrationType gstRegistrationTypeSnapshot, UUID createdBy, String createdByName,
        BigDecimal subtotal, BigDecimal lineDiscountTotal, BigDecimal billDiscountAmount,
        BigDecimal taxableAmount, BigDecimal cgstAmount, BigDecimal sgstAmount, BigDecimal taxAmount,
        BigDecimal roundOff, BigDecimal grandTotal, PaymentMode paymentMode, BigDecimal paidAmount,
        BigDecimal creditAmount, PaymentDetails paymentDetails, InvoiceStatus status,
        List<InvoiceItemResponse> items, Instant createdAt, Instant updatedAt) {}
