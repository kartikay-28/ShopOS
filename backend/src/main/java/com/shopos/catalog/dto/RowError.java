package com.shopos.catalog.dto;

public record RowError(int rowNumber, String field, String message) {}
