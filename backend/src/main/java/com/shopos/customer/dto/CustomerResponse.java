package com.shopos.customer.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record CustomerResponse(UUID id, String name, String phone, String gstin, String addressLine,
        BigDecimal udhaarBalance, BigDecimal creditLimit, @JsonProperty("isActive") boolean isActive,
        Instant createdAt, Instant updatedAt) {}
