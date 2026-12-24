package com.shopos.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
        @NotBlank @Size(max = 80) String fullName,
        @NotNull @Pattern(regexp = "^[6-9]\\d{9}$") String phone,
        @NotNull @Size(min = 8, max = 72) String password,
        @NotBlank @Size(max = 120) String shopName,
        @NotNull @Pattern(regexp = "^\\d{2}$") String stateCode) {}
