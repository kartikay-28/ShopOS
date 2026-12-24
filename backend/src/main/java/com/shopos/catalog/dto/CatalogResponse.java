package com.shopos.catalog.dto;

import java.time.Instant;
import java.util.List;

public record CatalogResponse(Instant serverTime, List<ProductResponse> products) {}
