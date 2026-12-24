package com.shopos.common.error;

import org.springframework.http.HttpStatus;

public enum ErrorCode {
    VALIDATION_FAILED(HttpStatus.BAD_REQUEST),
    UNAUTHENTICATED(HttpStatus.UNAUTHORIZED),
    INVALID_CREDENTIALS(HttpStatus.UNAUTHORIZED),
    INVALID_PIN(HttpStatus.UNAUTHORIZED),
    FORBIDDEN(HttpStatus.FORBIDDEN),
    DEMO_RESTRICTED(HttpStatus.FORBIDDEN),
    DISCOUNT_LIMIT_EXCEEDED(HttpStatus.FORBIDDEN),
    NOT_FOUND(HttpStatus.NOT_FOUND),
    INSUFFICIENT_STOCK(HttpStatus.CONFLICT),
    PRICE_CHANGED(HttpStatus.CONFLICT),
    STOCK_CHANGED(HttpStatus.CONFLICT),
    IDEMPOTENCY_KEY_REUSED(HttpStatus.CONFLICT),
    DUPLICATE_BARCODE(HttpStatus.CONFLICT),
    DUPLICATE_SKU(HttpStatus.CONFLICT),
    DUPLICATE_PHONE(HttpStatus.CONFLICT),
    SERIAL_ALREADY_SOLD(HttpStatus.CONFLICT),
    CREDIT_LIMIT_EXCEEDED(HttpStatus.CONFLICT),
    UDHAAR_REFUND_EXCEEDS_BALANCE(HttpStatus.CONFLICT),
    RETURN_QUANTITY_EXCEEDED(HttpStatus.CONFLICT),
    GST_NOT_REGISTERED(HttpStatus.CONFLICT),
    PAYMENT_EXCEEDS_BALANCE(HttpStatus.CONFLICT),
    CUSTOMER_HAS_BALANCE(HttpStatus.CONFLICT),
    OWNER_PROTECTED(HttpStatus.CONFLICT),
    PREFIX_LOCKED(HttpStatus.CONFLICT),
    SHOP_TYPE_LOCKED(HttpStatus.CONFLICT),
    PRODUCT_LIMIT_REACHED(HttpStatus.CONFLICT),
    CONCURRENT_UPDATE(HttpStatus.CONFLICT),
    RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS),
    PIN_LOCKED(HttpStatus.TOO_MANY_REQUESTS),
    INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR);

    private final HttpStatus status;

    ErrorCode(HttpStatus status) {
        this.status = status;
    }

    public HttpStatus status() {
        return status;
    }
}
