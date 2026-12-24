package com.shopos.analytics.dto;

import com.shopos.common.model.PaymentMode;
import java.math.BigDecimal;

public record PaymentModeTotal(PaymentMode mode, BigDecimal amount) {}
