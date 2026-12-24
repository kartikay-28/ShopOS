package com.shopos.shop.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.shopos.common.model.GstRegistrationType;
import com.shopos.common.model.ShopType;
import java.util.UUID;

public record ShopResponse(UUID id, String name, ShopType shopType, String phone, String addressLine,
        String city, String stateCode, String pincode, GstRegistrationType gstRegistrationType,
        String gstin, String upiId, String upiPayeeName, String invoicePrefix, ShopConfig configJson,
        boolean onboardingCompleted, @JsonProperty("isDemo") boolean isDemo) {}
