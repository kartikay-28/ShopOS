package com.shopos.billing.dto;

import com.shopos.common.model.InvoiceStatus;
import com.shopos.common.model.PaymentMode;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record InvoiceSummaryResponse(UUID id, String invoiceNumber, String customerNameSnapshot,
        BigDecimal grandTotal, PaymentMode paymentMode, BigDecimal creditAmount, InvoiceStatus status,
        String createdByName, Instant createdAt) {}
