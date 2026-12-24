package com.shopos.catalog.dto;

import java.util.List;

public record ProductImportResponse(boolean dryRun, int totalRows, int validRows, int createdCount,
        List<RowError> errors) {}
