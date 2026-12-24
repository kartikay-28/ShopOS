package com.shopos.auth;

import com.shopos.common.model.Role;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<User, UUID> {
    Optional<User> findByPhone(String phone);

    Optional<User> findByIdAndShopId(UUID id, UUID shopId);

    List<User> findByShopIdOrderByCreatedAt(UUID shopId);

    List<User> findByShopIdAndIsActiveTrueOrderByFullName(UUID shopId);

    List<User> findByShopIdAndRole(UUID shopId, Role role);

    boolean existsByPhone(String phone);
}
