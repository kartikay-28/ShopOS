package com.shopos.common.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import java.time.Duration;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.stereotype.Component;

@Component
public class RateLimiter {
    private static final long MAX_SIZE = 50_000L;

    private final ConcurrentHashMap<Duration, Cache<String, AtomicInteger>> caches = new ConcurrentHashMap<>();

    public void check(String key, int max, Duration window) {
        AtomicInteger count = cache(window).getIfPresent(key);
        if (count != null && count.get() >= max) {
            throw new ApiException(ErrorCode.RATE_LIMITED, "Too many attempts. Try again later.");
        }
    }

    public void hit(String key, Duration window) {
        cache(window).get(key, k -> new AtomicInteger()).incrementAndGet();
    }

    public void reset(String key) {
        caches.values().forEach(cache -> cache.invalidate(key));
    }

    private Cache<String, AtomicInteger> cache(Duration window) {
        return caches.computeIfAbsent(window,
                w -> Caffeine.newBuilder().expireAfterWrite(w).maximumSize(MAX_SIZE).build());
    }
}
