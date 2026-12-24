package com.shopos.shop.dto;

import com.shopos.common.model.GstRegistrationType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record ShopUpdateRequest(
        @NotBlank @Size(max = 120) String name,
        @Pattern(regexp = "^[6-9]\\d{9}$") String phone,
        @Size(max = 250) String addressLine,
        @Size(max = 80) String city,
        @NotNull @Pattern(regexp = "^\\d{2}$") String stateCode,
        @Pattern(regexp = "^\\d{6}$") String pincode,
        @NotNull GstRegistrationType gstRegistrationType,
        @Pattern(regexp = "^\\d{2}[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$") String gstin,
        @Size(max = 100) @Pattern(regexp = "^[A-Za-z0-9._-]+@[A-Za-z][A-Za-z0-9.-]*$") String upiId,
        @Size(max = 80) String upiPayeeName,
        @NotNull @Pattern(regexp = "^[A-Z0-9]{1,4}$") String invoicePrefix) {}
