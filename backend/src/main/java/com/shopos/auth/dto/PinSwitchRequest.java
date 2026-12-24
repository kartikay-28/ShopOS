package com.shopos.auth.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.util.UUID;

public record PinSwitchRequest(@NotNull UUID userId, @NotNull @Pattern(regexp = "^\\d{4}$") String pin) {}
