package com.shopos.billing;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface InvoiceRepository extends JpaRepository<Invoice, UUID>, JpaSpecificationExecutor<Invoice> {
    Optional<Invoice> findByIdAndShopId(UUID id, UUID shopId);

    Optional<Invoice> findByShopIdAndIdempotencyKey(UUID shopId, UUID idempotencyKey);

    Optional<Invoice> findByPublicToken(String publicToken);

    boolean existsByShopIdAndFinancialYear(UUID shopId, String financialYear);
}
