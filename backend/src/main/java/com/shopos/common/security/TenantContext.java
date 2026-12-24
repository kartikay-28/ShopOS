package com.shopos.common.security;

import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import java.util.UUID;
import java.util.function.Supplier;

public final class TenantContext {
    private static final ThreadLocal<CurrentUser> HOLDER = new ThreadLocal<>();

    private TenantContext() {}

    public static void set(CurrentUser user) {
        HOLDER.set(user);
    }

    public static CurrentUser require() {
        CurrentUser user = HOLDER.get();
        if (user == null) {
            throw new ApiException(ErrorCode.UNAUTHENTICATED, "Sign in required");
        }
        return user;
    }

    public static UUID shopId() {
        return require().shopId();
    }

    public static void clear() {
        HOLDER.remove();
    }

    /** For startup seeding and tests only. */
    public static <T> T runAs(CurrentUser user, Supplier<T> work) {
        CurrentUser previous = HOLDER.get();
        HOLDER.set(user);
        try {
            return work.get();
        } finally {
            if (previous == null) {
                HOLDER.remove();
            } else {
                HOLDER.set(previous);
            }
        }
    }
}
