package com.shopos.billing.dto;

public record PublicShop(String name, String addressLine, String city, String stateCode, String pincode,
        String phone, String gstin, String receiptFooter) {}
