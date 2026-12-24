package com.shopos.analytics.dto;

import com.shopos.customer.dto.CustomerResponse;
import java.math.BigDecimal;
import java.util.List;

public record UdhaarSummaryResponse(BigDecimal totalOutstanding, List<CustomerResponse> customers) {}
