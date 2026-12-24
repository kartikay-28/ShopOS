package com.shopos.billing;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SalesReturnItemRepository extends JpaRepository<SalesReturnItem, UUID> {
    List<SalesReturnItem> findByShopIdAndReturnIdIn(UUID shopId, Collection<UUID> returnIds);
}
