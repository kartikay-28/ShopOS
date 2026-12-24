package com.shopos.common.error;

import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.Nullable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    private static final Map<String, ErrorCode> CONSTRAINTS = Map.of(
            "ux_products_shop_barcode_active", ErrorCode.DUPLICATE_BARCODE,
            "ux_products_shop_sku_active", ErrorCode.DUPLICATE_SKU,
            "ux_users_phone", ErrorCode.DUPLICATE_PHONE,
            "ux_customers_shop_phone", ErrorCode.DUPLICATE_PHONE);

    public static ProblemDetail problem(ErrorCode code, String detail) {
        ProblemDetail p = ProblemDetail.forStatusAndDetail(code.status(), detail);
        p.setTitle(code.status().getReasonPhrase());
        p.setProperty("code", code.name());
        return p;
    }

    @ExceptionHandler(ApiException.class)
    ProblemDetail api(ApiException ex) {
        ProblemDetail p = problem(ex.code(), ex.getMessage());
        ex.properties().forEach(p::setProperty);
        return p;
    }

    @ExceptionHandler(AccessDeniedException.class)
    ProblemDetail denied(AccessDeniedException ex) {
        return problem(ErrorCode.FORBIDDEN, "Not allowed for your role");
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    ProblemDetail integrity(DataIntegrityViolationException ex) {
        String message = String.valueOf(ex.getMostSpecificCause().getMessage());
        return CONSTRAINTS.entrySet().stream()
                .filter(e -> message.contains(e.getKey()))
                .findFirst()
                .map(e -> problem(e.getValue(), "Value is already in use"))
                .orElseGet(() -> unexpected(ex));
    }

    @ExceptionHandler(PessimisticLockingFailureException.class)
    ProblemDetail locking(PessimisticLockingFailureException ex) {
        return problem(ErrorCode.CONCURRENT_UPDATE, "The record was busy. Try again.");
    }

    @ExceptionHandler(Exception.class)
    ProblemDetail unexpected(Exception ex) {
        log.error("Unhandled error", ex);
        return problem(ErrorCode.INTERNAL_ERROR, "Something went wrong");
    }

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(MethodArgumentNotValidException ex,
            HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        ProblemDetail p = problem(ErrorCode.VALIDATION_FAILED, "Request validation failed");
        p.setProperty("errors", ex.getBindingResult().getFieldErrors().stream()
                .map(f -> Map.of("field", f.getField(), "message", String.valueOf(f.getDefaultMessage())))
                .toList());
        return ResponseEntity.badRequest().body(p);
    }

    @Override
    protected ResponseEntity<Object> handleExceptionInternal(Exception ex, @Nullable Object body,
            HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        ResponseEntity<Object> response = super.handleExceptionInternal(ex, body, headers, status, request);
        if (response != null && response.getBody() instanceof ProblemDetail p
                && (p.getProperties() == null || !p.getProperties().containsKey("code"))) {
            p.setProperty("code", status.value() == 404 ? ErrorCode.NOT_FOUND.name()
                    : status.is4xxClientError() ? ErrorCode.VALIDATION_FAILED.name()
                    : ErrorCode.INTERNAL_ERROR.name());
        }
        return response;
    }
}
