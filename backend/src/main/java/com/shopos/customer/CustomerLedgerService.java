package com.shopos.customer;

import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.LedgerEntryType;
import com.shopos.common.model.PaymentMode;
import com.shopos.common.model.ReferenceType;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import com.shopos.common.util.RequestHasher;
import com.shopos.common.web.PageResponse;
import com.shopos.customer.dto.LedgerAdjustmentRequest;
import com.shopos.customer.dto.LedgerEntryResponse;
import com.shopos.customer.dto.UdhaarPaymentRequest;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CustomerLedgerService {
    public record LedgerResult(LedgerEntryResponse entry, boolean replayed) {}

    private record LockedCustomer(BigDecimal udhaarBalance, BigDecimal creditLimit, boolean isActive) {}

    private final CustomerRepository customers;
    private final CustomerLedgerEntryRepository entries;
    private final JdbcClient jdbc;
    private final RequestHasher hasher;
    private final Clock clock;

    public CustomerLedgerService(CustomerRepository customers, CustomerLedgerEntryRepository entries,
                                 JdbcClient jdbc, RequestHasher hasher, Clock clock) {
        this.customers = customers;
        this.entries = entries;
        this.jdbc = jdbc;
        this.hasher = hasher;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PageResponse<LedgerEntryResponse> history(UUID customerId, int page, int size) {
        UUID shopId = TenantContext.shopId();
        customers.findByIdAndShopId(customerId, shopId)
                .orElseThrow(() -> ApiException.notFound("Customer"));

        Page<CustomerLedgerEntry> result = entries.findByShopIdAndCustomerIdOrderByCreatedAtDesc(
                shopId, customerId, PageRequest.of(Math.max(0, page), Math.clamp(size, 1, 100)));

        if (result.isEmpty()) {
            return PageResponse.of(result.map(e -> toResponse(e, null, null)));
        }

        Set<UUID> userIds = result.getContent().stream()
                .map(CustomerLedgerEntry::getCreatedBy).collect(Collectors.toSet());
        Set<UUID> invoiceIds = result.getContent().stream()
                .filter(e -> e.getReferenceType() == ReferenceType.INVOICE && e.getReferenceId() != null)
                .map(CustomerLedgerEntry::getReferenceId).collect(Collectors.toSet());
        Set<UUID> returnIds = result.getContent().stream()
                .filter(e -> e.getReferenceType() == ReferenceType.RETURN && e.getReferenceId() != null)
                .map(CustomerLedgerEntry::getReferenceId).collect(Collectors.toSet());

        Map<UUID, String> userNames = loadMap(
                "SELECT id, full_name FROM users WHERE shop_id = :shopId AND id IN (:ids)",
                shopId, userIds, "full_name");
        Map<UUID, String> invoiceNumbers = loadMap(
                "SELECT id, invoice_number FROM invoices WHERE shop_id = :shopId AND id IN (:ids)",
                shopId, invoiceIds, "invoice_number");
        Map<UUID, String> returnNumbers = loadMap(
                "SELECT id, return_number FROM sales_returns WHERE shop_id = :shopId AND id IN (:ids)",
                shopId, returnIds, "return_number");

        return PageResponse.of(result.map(e -> {
            String refNo = null;
            if (e.getReferenceType() == ReferenceType.INVOICE) {
                refNo = invoiceNumbers.get(e.getReferenceId());
            } else if (e.getReferenceType() == ReferenceType.RETURN) {
                refNo = returnNumbers.get(e.getReferenceId());
            }
            return toResponse(e, refNo, userNames.get(e.getCreatedBy()));
        }));
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public BigDecimal increaseForSale(UUID customerId, BigDecimal amount) {
        UUID shopId = TenantContext.shopId();
        LockedCustomer locked = lockCustomer(shopId, customerId);
        if (!locked.isActive()) {
            throw ApiException.notFound("Customer");
        }
        BigDecimal next = locked.udhaarBalance().add(amount);
        if (locked.creditLimit() != null && next.compareTo(locked.creditLimit()) > 0) {
            throw new ApiException(ErrorCode.CREDIT_LIMIT_EXCEEDED, "Credit limit exceeded",
                    Map.of("creditLimit", locked.creditLimit(), "udhaarBalance", locked.udhaarBalance()));
        }
        updateBalance(shopId, customerId, next);
        return next;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void recordSaleCredit(UUID customerId, BigDecimal amount, BigDecimal balanceAfter,
                                 UUID invoiceId, Instant occurredAt) {
        CurrentUser me = TenantContext.require();
        var e = new CustomerLedgerEntry();
        e.setShopId(me.shopId());
        e.setCustomerId(customerId);
        e.setEntryType(LedgerEntryType.SALE_CREDIT);
        e.setAmount(amount);
        e.setBalanceAfter(balanceAfter);
        e.setReferenceType(ReferenceType.INVOICE);
        e.setReferenceId(invoiceId);
        e.setCreatedBy(me.userId());
        e.setCreatedAt(occurredAt);
        entries.save(e);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void decreaseForReturn(UUID customerId, BigDecimal refundAmount, UUID returnId, Instant occurredAt) {
        if (refundAmount.signum() <= 0) {
            return;
        }
        CurrentUser me = TenantContext.require();
        LockedCustomer locked = lockCustomer(me.shopId(), customerId);
        if (refundAmount.compareTo(locked.udhaarBalance()) > 0) {
            throw new ApiException(ErrorCode.UDHAAR_REFUND_EXCEEDS_BALANCE,
                    "Udhaar refund exceeds customer balance");
        }
        BigDecimal next = locked.udhaarBalance().subtract(refundAmount);
        updateBalance(me.shopId(), customerId, next);

        var e = new CustomerLedgerEntry();
        e.setShopId(me.shopId());
        e.setCustomerId(customerId);
        e.setEntryType(LedgerEntryType.RETURN_CREDIT);
        e.setAmount(refundAmount.negate());
        e.setBalanceAfter(next);
        e.setReferenceType(ReferenceType.RETURN);
        e.setReferenceId(returnId);
        e.setCreatedBy(me.userId());
        e.setCreatedAt(occurredAt);
        entries.save(e);
    }

    @Transactional
    public LedgerResult recordPayment(UUID customerId, UdhaarPaymentRequest request) {
        if (request.paymentMode() != PaymentMode.CASH
                && request.paymentMode() != PaymentMode.UPI
                && request.paymentMode() != PaymentMode.CARD) {
            throw ApiException.invalid("paymentMode", "Must be CASH, UPI or CARD");
        }
        CurrentUser me = TenantContext.require();
        LockedCustomer locked = lockCustomer(me.shopId(), customerId);

        String requestHash = hasher.hash(Map.of("customerId", customerId, "body", request));
        var existing = entries.findByShopIdAndIdempotencyKey(me.shopId(), request.idempotencyKey());
        if (existing.isPresent()) {
            CustomerLedgerEntry row = existing.get();
            if (!row.getRequestHash().equals(requestHash) || !row.getCustomerId().equals(customerId)) {
                throw new ApiException(ErrorCode.IDEMPOTENCY_KEY_REUSED,
                        "Idempotency key was already used for a different request");
            }
            return new LedgerResult(toResponse(row, null, loadUserName(me.shopId(), row.getCreatedBy())), true);
        }

        if (!locked.isActive()) {
            throw ApiException.notFound("Customer");
        }
        if (request.amount().compareTo(locked.udhaarBalance()) > 0) {
            throw new ApiException(ErrorCode.PAYMENT_EXCEEDS_BALANCE,
                    "Payment exceeds customer udhaar balance");
        }

        BigDecimal next = locked.udhaarBalance().subtract(request.amount());
        updateBalance(me.shopId(), customerId, next);

        var e = new CustomerLedgerEntry();
        e.setShopId(me.shopId());
        e.setCustomerId(customerId);
        e.setEntryType(LedgerEntryType.PAYMENT);
        e.setAmount(request.amount().negate());
        e.setBalanceAfter(next);
        e.setPaymentMode(request.paymentMode());
        e.setIdempotencyKey(request.idempotencyKey());
        e.setRequestHash(requestHash);
        e.setNote(blankToNull(request.note()));
        e.setCreatedBy(me.userId());
        e.setCreatedAt(clock.instant());
        entries.saveAndFlush(e);

        return new LedgerResult(toResponse(e, null, loadUserName(me.shopId(), me.userId())), false);
    }

    @Transactional
    public LedgerResult adjust(UUID customerId, LedgerAdjustmentRequest request) {
        if (request.entryType() != LedgerEntryType.OPENING_BALANCE
                && request.entryType() != LedgerEntryType.ADJUSTMENT) {
            throw ApiException.invalid("entryType", "Must be OPENING_BALANCE or ADJUSTMENT");
        }
        CurrentUser me = TenantContext.require();
        LockedCustomer locked = lockCustomer(me.shopId(), customerId);

        String requestHash = hasher.hash(Map.of("customerId", customerId, "body", request));
        var existing = entries.findByShopIdAndIdempotencyKey(me.shopId(), request.idempotencyKey());
        if (existing.isPresent()) {
            CustomerLedgerEntry row = existing.get();
            if (!row.getRequestHash().equals(requestHash) || !row.getCustomerId().equals(customerId)) {
                throw new ApiException(ErrorCode.IDEMPOTENCY_KEY_REUSED,
                        "Idempotency key was already used for a different request");
            }
            return new LedgerResult(toResponse(row, null, loadUserName(me.shopId(), row.getCreatedBy())), true);
        }

        if (!locked.isActive()) {
            throw ApiException.notFound("Customer");
        }
        if (request.entryType() == LedgerEntryType.OPENING_BALANCE) {
            if (request.amount().signum() <= 0) {
                throw ApiException.invalid("amount", "Opening balance must be positive");
            }
            if (entries.existsByShopIdAndCustomerId(me.shopId(), customerId)) {
                throw ApiException.invalid("entryType",
                        "Opening balance is only allowed when the customer has no ledger entries");
            }
        } else if (request.amount().signum() == 0) {
            throw ApiException.invalid("amount", "Adjustment amount must not be zero");
        }

        BigDecimal next = locked.udhaarBalance().add(request.amount());
        if (next.signum() < 0) {
            throw ApiException.invalid("amount", "Adjustment would make udhaar balance negative");
        }
        updateBalance(me.shopId(), customerId, next);

        var e = new CustomerLedgerEntry();
        e.setShopId(me.shopId());
        e.setCustomerId(customerId);
        e.setEntryType(request.entryType());
        e.setAmount(request.amount());
        e.setBalanceAfter(next);
        e.setIdempotencyKey(request.idempotencyKey());
        e.setRequestHash(requestHash);
        e.setNote(request.note().strip());
        e.setCreatedBy(me.userId());
        e.setCreatedAt(clock.instant());
        entries.saveAndFlush(e);

        return new LedgerResult(toResponse(e, null, loadUserName(me.shopId(), me.userId())), false);
    }

    private LockedCustomer lockCustomer(UUID shopId, UUID customerId) {
        return jdbc.sql("""
                        SELECT udhaar_balance, credit_limit, is_active
                        FROM customers
                        WHERE id = :id AND shop_id = :shopId
                        FOR NO KEY UPDATE
                        """)
                .param("id", customerId)
                .param("shopId", shopId)
                .query((rs, n) -> new LockedCustomer(
                        rs.getBigDecimal("udhaar_balance"),
                        rs.getBigDecimal("credit_limit"),
                        rs.getBoolean("is_active")))
                .optional()
                .orElseThrow(() -> ApiException.notFound("Customer"));
    }

    private void updateBalance(UUID shopId, UUID customerId, BigDecimal balance) {
        jdbc.sql("""
                        UPDATE customers
                        SET udhaar_balance = :balance
                        WHERE id = :id AND shop_id = :shopId
                        """)
                .param("balance", balance)
                .param("id", customerId)
                .param("shopId", shopId)
                .update();
    }

    private String loadUserName(UUID shopId, UUID userId) {
        return jdbc.sql("SELECT full_name FROM users WHERE shop_id = :shopId AND id = :id")
                .param("shopId", shopId)
                .param("id", userId)
                .query(String.class)
                .optional()
                .orElse(null);
    }

    private Map<UUID, String> loadMap(String sql, UUID shopId, Set<UUID> ids, String column) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<UUID, String> out = new HashMap<>();
        jdbc.sql(sql)
                .param("shopId", shopId)
                .param("ids", ids)
                .query(rs -> {
                    out.put(rs.getObject("id", UUID.class), rs.getString(column));
                });
        return out;
    }

    private static LedgerEntryResponse toResponse(CustomerLedgerEntry e, String referenceNumber,
                                                  String createdByName) {
        return new LedgerEntryResponse(
                e.getId(),
                e.getCustomerId(),
                e.getEntryType(),
                e.getAmount(),
                e.getBalanceAfter(),
                e.getPaymentMode(),
                e.getReferenceType(),
                e.getReferenceId(),
                referenceNumber,
                e.getNote(),
                e.getCreatedBy(),
                createdByName,
                e.getCreatedAt());
    }

    private static String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
