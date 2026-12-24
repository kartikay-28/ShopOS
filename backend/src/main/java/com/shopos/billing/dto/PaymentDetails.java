package com.shopos.billing.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;

public record PaymentDetails(
        @NotEmpty @Size(max = 4) List<@Valid PaymentSplit> splits,
        @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal cashTendered,
        BigDecimal changeReturned) {}
