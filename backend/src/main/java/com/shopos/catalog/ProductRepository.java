package com.shopos.catalog;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface ProductRepository extends JpaRepository<Product, UUID>, JpaSpecificationExecutor<Product> {
    Optional<Product> findByIdAndShopId(UUID id, UUID shopId);

    Optional<Product> findByIdAndShopIdAndIsActiveTrue(UUID id, UUID shopId);

    List<Product> findByShopIdAndIdInAndIsActiveTrue(UUID shopId, Collection<UUID> ids);

    Optional<Product> findByShopIdAndBarcodeAndIsActiveTrue(UUID shopId, String barcode);

    Optional<Product> findFirstByShopIdAndSkuIgnoreCaseAndIsActiveTrue(UUID shopId, String sku);

    List<Product> findByShopIdAndIsActiveTrueOrderByName(UUID shopId);

    List<Product> findByShopIdAndUpdatedAtGreaterThanEqual(UUID shopId, Instant updatedSince);

    long countByShopIdAndIsActiveTrue(UUID shopId);

    boolean existsByShopIdAndBarcodeAndIsActiveTrue(UUID shopId, String barcode);

    boolean existsByShopId(UUID shopId);
}
