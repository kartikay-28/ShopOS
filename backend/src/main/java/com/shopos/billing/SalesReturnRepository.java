package com.shopos.billing;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SalesReturnRepository extends JpaRepository<SalesReturn, UUID> {
    List<SalesReturn> findByShopIdAndInvoiceIdOrderByCreatedAt(UUID shopId, UUID invoiceId);

    Optional<SalesReturn> findByShopIdAndIdempotencyKey(UUID shopId, UUID idempotencyKey);
}
