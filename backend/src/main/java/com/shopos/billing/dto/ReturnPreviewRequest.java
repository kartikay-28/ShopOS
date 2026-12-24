package com.shopos.billing.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;

public record ReturnPreviewRequest(@NotEmpty @Size(max = 100) List<@Valid ReturnLineRequest> items) {}
