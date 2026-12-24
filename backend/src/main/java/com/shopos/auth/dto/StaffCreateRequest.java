package com.shopos.auth.dto;

import com.shopos.common.model.Role;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record StaffCreateRequest(
        @NotBlank @Size(max = 80) String fullName,
        @NotNull Role role,
        @NotNull @Pattern(regexp = "^\\d{4}$") String pin,
        @Pattern(regexp = "^[6-9]\\d{9}$") String phone,
        @Size(min = 8, max = 72) String password) {}
