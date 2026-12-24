package com.shopos.customer.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record CustomerRequest(
        @NotBlank @Size(max = 80) String name,
        @Pattern(regexp = "^[6-9]\\d{9}$") String phone,
        @Pattern(regexp = "^\\d{2}[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$") String gstin,
        @Size(max = 250) String addressLine,
        @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal creditLimit) {}
