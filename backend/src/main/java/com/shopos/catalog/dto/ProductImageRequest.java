package com.shopos.catalog.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ProductImageRequest(
        @NotBlank @Size(max = 500) String imageUrl,
        @NotBlank @Size(max = 255) String imagePublicId) {}
