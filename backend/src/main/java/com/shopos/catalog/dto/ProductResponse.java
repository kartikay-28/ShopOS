package com.shopos.catalog.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.shopos.common.model.BarcodeSource;
import com.shopos.common.model.Unit;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public record ProductResponse(UUID id, String name, String sku, String barcode, BarcodeSource barcodeSource,
        String category, Unit unit, String hsnCode, BigDecimal sellingPrice, BigDecimal mrp,
        @JsonInclude(JsonInclude.Include.NON_NULL) BigDecimal costPrice,
        BigDecimal taxRate, boolean taxInclusive, BigDecimal stockQty, BigDecimal lowStockThreshold,
        String imageUrl, String imagePublicId, Map<String, Object> attributesJson,
        @JsonProperty("isActive") boolean isActive, Instant createdAt, Instant updatedAt) {}
