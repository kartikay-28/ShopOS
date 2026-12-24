package com.shopos.analytics.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record DashboardResponse(LocalDate from, LocalDate to, BigDecimal netSales, long billCount,
        BigDecimal averageBill, BigDecimal grossProfit, List<PaymentModeTotal> paymentSplit,
        List<DailySales> salesTrend, List<TopProduct> topProducts, long lowStockCount,
        BigDecimal udhaarOutstanding) {}
