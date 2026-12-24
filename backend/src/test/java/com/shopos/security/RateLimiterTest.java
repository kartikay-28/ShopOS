package com.shopos.security;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.security.RateLimiter;
import java.time.Duration;
import org.junit.jupiter.api.Test;

class RateLimiterTest {
    private final RateLimiter limiter = new RateLimiter();

    @Test
    void blocksOnceMaxAttemptsReachedAndAllowsReset() {
        String key = "login:9876543210";
        Duration window = Duration.ofMinutes(15);

        for (int i = 0; i < 5; i++) {
            assertThatCode(() -> limiter.check(key, 5, window)).doesNotThrowAnyException();
            limiter.hit(key, window);
        }

        assertThatThrownBy(() -> limiter.check(key, 5, window))
                .isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).code())
                .isEqualTo(ErrorCode.RATE_LIMITED);

        // A different key is unaffected.
        assertThatCode(() -> limiter.check("login:9876543211", 5, window)).doesNotThrowAnyException();

        // Reset clears the counter.
        limiter.reset(key);
        assertThatCode(() -> limiter.check(key, 5, window)).doesNotThrowAnyException();
    }

    @Test
    void expiresAfterWindowElapses() throws InterruptedException {
        String key = "bill:127.0.0.1";
        Duration window = Duration.ofMillis(100);

        limiter.hit(key, window);
        limiter.hit(key, window);
        assertThatThrownBy(() -> limiter.check(key, 2, window))
                .isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).code())
                .isEqualTo(ErrorCode.RATE_LIMITED);

        Thread.sleep(160);

        assertThatCode(() -> limiter.check(key, 2, window)).doesNotThrowAnyException();
    }
}
