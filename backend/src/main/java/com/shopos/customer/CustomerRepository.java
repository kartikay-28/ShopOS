package com.shopos.customer;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface CustomerRepository extends JpaRepository<Customer, UUID>, JpaSpecificationExecutor<Customer> {
    Optional<Customer> findByIdAndShopId(UUID id, UUID shopId);

    Optional<Customer> findByIdAndShopIdAndIsActiveTrue(UUID id, UUID shopId);

    Optional<Customer> findByShopIdAndPhoneAndIsActiveTrue(UUID shopId, String phone);
}
