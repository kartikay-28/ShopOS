package com.shopos.catalog.dto;

import java.math.BigDecimal;
import java.util.Map;

public record ProductImportRow(String name, String barcode, String sku, String category, String unit,
        String hsnCode, BigDecimal sellingPrice, BigDecimal mrp, BigDecimal costPrice, BigDecimal taxRate,
        Boolean taxInclusive, BigDecimal stockQty, BigDecimal lowStockThreshold,
        Map<String, Object> attributesJson) {}
