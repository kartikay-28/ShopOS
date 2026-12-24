package com.shopos.customer;

import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.Role;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import com.shopos.common.util.Money;
import com.shopos.common.web.PageResponse;
import com.shopos.customer.dto.CustomerRequest;
import com.shopos.customer.dto.CustomerResponse;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CustomerService {
    private final CustomerRepository repo;
    private final JdbcClient jdbc;
    private final EntityManager em;
    private final Clock clock;

    public CustomerService(CustomerRepository repo, JdbcClient jdbc, EntityManager em, Clock clock) {
        this.repo = repo;
        this.jdbc = jdbc;
        this.em = em;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PageResponse<CustomerResponse> list(String q, int page, int size) {
        UUID shopId = TenantContext.shopId();
        int safePage = Math.max(0, page);
        int safeSize = Math.clamp(size, 1, 100);

        Specification<Customer> spec = (root, query, cb) -> cb.and(
                cb.equal(root.get("shopId"), shopId),
                cb.isTrue(root.get("isActive")));

        if (q != null && !q.isBlank()) {
            String pattern = "%" + escapeLike(q.strip().toLowerCase(Locale.ROOT)) + "%";
            spec = spec.and((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("name")), pattern, '\\'),
                    cb.like(cb.lower(root.get("phone")), pattern, '\\')));
        }

        Page<Customer> result = repo.findAll(
                spec, PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.ASC, "name")));
        return PageResponse.of(result.map(CustomerService::toResponse));
    }

    @Transactional
    public CustomerResponse create(CustomerRequest request) {
        CurrentUser me = TenantContext.require();
        if (me.role() == Role.CASHIER && request.creditLimit() != null) {
            throw new ApiException(ErrorCode.FORBIDDEN, "Cashiers cannot set a credit limit");
        }
        checkPhoneUnique(me.shopId(), request.phone(), null);

        Instant now = clock.instant();
        var c = new Customer();
        c.setShopId(me.shopId());
        c.setName(request.name().strip());
        c.setPhone(request.phone());
        c.setGstin(request.gstin());
        c.setAddressLine(blankToNull(request.addressLine()));
        c.setUdhaarBalance(Money.ZERO);
        c.setCreditLimit(request.creditLimit());
        c.setActive(true);
        c.setCreatedAt(now);
        c.setUpdatedAt(now);
        repo.saveAndFlush(c);
        return toResponse(c);
    }

    @Transactional(readOnly = true)
    public CustomerResponse get(UUID id) {
        Customer c = repo.findByIdAndShopId(id, TenantContext.shopId())
                .orElseThrow(() -> ApiException.notFound("Customer"));
        return toResponse(c);
    }

    @Transactional
    public CustomerResponse update(UUID id, CustomerRequest request) {
        UUID shopId = TenantContext.shopId();
        Customer c = repo.findByIdAndShopIdAndIsActiveTrue(id, shopId)
                .orElseThrow(() -> ApiException.notFound("Customer"));
        checkPhoneUnique(shopId, request.phone(), c.getId());

        c.setName(request.name().strip());
        c.setPhone(request.phone());
        c.setGstin(request.gstin());
        c.setAddressLine(blankToNull(request.addressLine()));
        c.setCreditLimit(request.creditLimit());
        c.setUpdatedAt(clock.instant());
        repo.flush();
        em.refresh(c);
        return toResponse(c);
    }

    @Transactional
    public void deactivate(UUID id) {
        UUID shopId = TenantContext.shopId();
        BigDecimal balance = jdbc.sql("""
                        SELECT udhaar_balance
                        FROM customers
                        WHERE id = :id AND shop_id = :shopId AND is_active
                        FOR NO KEY UPDATE
                        """)
                .param("id", id)
                .param("shopId", shopId)
                .query(BigDecimal.class)
                .optional()
                .orElseThrow(() -> ApiException.notFound("Customer"));
        if (balance.signum() > 0) {
            throw new ApiException(ErrorCode.CUSTOMER_HAS_BALANCE,
                    "Customer with an outstanding udhaar balance cannot be deactivated");
        }
        jdbc.sql("""
                        UPDATE customers
                        SET is_active = FALSE
                        WHERE id = :id AND shop_id = :shopId
                        """)
                .param("id", id)
                .param("shopId", shopId)
                .update();
    }

    @Transactional(readOnly = true)
    public Customer requireActive(UUID id) {
        return repo.findByIdAndShopIdAndIsActiveTrue(id, TenantContext.shopId())
                .orElseThrow(() -> ApiException.notFound("Customer"));
    }

    private void checkPhoneUnique(UUID shopId, String phone, UUID selfId) {
        if (phone == null) {
            return;
        }
        repo.findByShopIdAndPhoneAndIsActiveTrue(shopId, phone)
                .filter(existing -> !existing.getId().equals(selfId))
                .ifPresent(existing -> {
                    throw new ApiException(ErrorCode.DUPLICATE_PHONE, "Phone number is already in use");
                });
    }

    public static CustomerResponse toResponse(Customer c) {
        return new CustomerResponse(
                c.getId(),
                c.getName(),
                c.getPhone(),
                c.getGstin(),
                c.getAddressLine(),
                c.getUdhaarBalance(),
                c.getCreditLimit(),
                c.isActive(),
                c.getCreatedAt(),
                c.getUpdatedAt());
    }

    private static String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
