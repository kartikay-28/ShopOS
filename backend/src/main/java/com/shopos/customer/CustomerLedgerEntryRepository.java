package com.shopos.customer;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CustomerLedgerEntryRepository extends JpaRepository<CustomerLedgerEntry, UUID> {
    Page<CustomerLedgerEntry> findByShopIdAndCustomerIdOrderByCreatedAtDesc(
            UUID shopId, UUID customerId, Pageable pageable);

    Optional<CustomerLedgerEntry> findByShopIdAndIdempotencyKey(UUID shopId, UUID idempotencyKey);

    boolean existsByShopIdAndCustomerId(UUID shopId, UUID customerId);
}
