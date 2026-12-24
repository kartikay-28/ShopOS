package com.shopos.common.security;

import com.shopos.common.model.Role;
import java.util.UUID;

public record CurrentUser(UUID userId, UUID shopId, Role role, boolean demo) {
    public boolean canSeeCost() {
        return role != Role.CASHIER;
    }
}
