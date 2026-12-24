package com.shopos.auth.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.shopos.common.model.Role;
import java.time.Instant;
import java.util.UUID;

public record UserResponse(UUID id, String fullName, String phone, Role role,
        @JsonProperty("isActive") boolean isActive, boolean hasPin,
        Instant lastLoginAt, Instant createdAt) {}
