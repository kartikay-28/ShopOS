package com.shopos.auth.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.shopos.common.model.Role;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record StaffUpdateRequest(
        @NotBlank @Size(max = 80) String fullName,
        @NotNull Role role,
        @NotNull @JsonProperty("isActive") Boolean isActive,
        @Pattern(regexp = "^[6-9]\\d{9}$") String phone,
        @Size(min = 8, max = 72) String password) {}
