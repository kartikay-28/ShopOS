package com.shopos.billing.dto;

import java.math.BigDecimal;
import java.time.Instant;

public record PublicReturn(String returnNumber, BigDecimal refundTotal, Instant createdAt) {}
