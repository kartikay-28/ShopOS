package com.shopos.auth.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

public record PinUpdateRequest(@NotNull @Pattern(regexp = "^\\d{4}$") String pin) {}
