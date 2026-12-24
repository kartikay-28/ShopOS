package com.shopos.catalog.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/** Rows are not @Valid: ProductImportService validates each and reports per-row errors. */
public record ProductImportRequest(boolean dryRun, @NotEmpty @Size(max = 500) List<@NotNull ProductImportRow> rows) {}
