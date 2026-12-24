package com.shopos.media.dto;

public record MediaSignatureResponse(String cloudName, String apiKey, long timestamp, String publicId,
        String allowedFormats, String signature, String uploadUrl) {}
