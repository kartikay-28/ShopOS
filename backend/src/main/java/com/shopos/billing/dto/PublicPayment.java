package com.shopos.billing.dto;

import com.shopos.common.model.PaymentMode;
import java.math.BigDecimal;

public record PublicPayment(PaymentMode mode, BigDecimal amount) {}
