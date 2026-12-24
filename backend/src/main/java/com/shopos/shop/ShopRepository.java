package com.shopos.shop;

import com.shopos.common.model.ShopType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ShopRepository extends JpaRepository<Shop, UUID> {
    Optional<Shop> findFirstByIsDemoTrueAndShopType(ShopType shopType);
}
