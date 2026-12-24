package com.shopos.common.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class UserStatusService {
    public record Status(UUID shopId, boolean active, int tokenVersion) {}

    private final JdbcClient jdbc;
    private final Cache<UUID, Optional<Status>> cache =
            Caffeine.newBuilder().expireAfterWrite(Duration.ofSeconds(60)).maximumSize(10_000).build();

    public UserStatusService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Status> get(UUID userId) {
        return cache.get(userId, id -> jdbc
                .sql("SELECT shop_id, is_active, token_version FROM users WHERE id = :id")
                .param("id", id)
                .query((rs, n) -> new Status(rs.getObject("shop_id", UUID.class),
                        rs.getBoolean("is_active"), rs.getInt("token_version")))
                .optional());
    }

    /** Evicts after commit, so a concurrent request cannot re-cache the old row. */
    public void evictAfterCommit(UUID userId) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            cache.invalidate(userId);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                cache.invalidate(userId);
            }
        });
    }
}
