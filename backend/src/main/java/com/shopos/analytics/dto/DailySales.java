package com.shopos.analytics.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

public record DailySales(LocalDate date, BigDecimal netSales, long billCount) {}
