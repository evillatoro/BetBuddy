package com.betbuddy.chat.espn;

import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TtlCacheTest {

    private final AtomicReference<Instant> now =
            new AtomicReference<>(Instant.parse("2027-01-01T12:00:00Z"));
    private final TtlCache<String> cache = new TtlCache<>(now::get);
    private static final Duration TTL = Duration.ofSeconds(60);

    @Test
    void freshEntrySkipsLoader() {
        AtomicInteger loads = new AtomicInteger();
        java.util.function.Supplier<String> load = () -> "v" + loads.incrementAndGet();
        assertThat(cache.get("k", TTL, load::get)).isEqualTo("v1");
        now.updateAndGet(t -> t.plusSeconds(59));
        assertThat(cache.get("k", TTL, load::get)).isEqualTo("v1");
        assertThat(loads.get()).isEqualTo(1);
    }

    @Test
    void expiredEntryReloads() {
        AtomicInteger loads = new AtomicInteger();
        assertThat(cache.get("k", TTL, () -> "v" + loads.incrementAndGet())).isEqualTo("v1");
        now.updateAndGet(t -> t.plusSeconds(61));
        assertThat(cache.get("k", TTL, () -> "v" + loads.incrementAndGet())).isEqualTo("v2");
    }

    @Test
    void staleServedOnLoaderFailure() {
        assertThat(cache.get("k", TTL, () -> "good")).isEqualTo("good");
        now.updateAndGet(t -> t.plusSeconds(3600));
        assertThat(cache.get("k", TTL, () -> {
            throw new RuntimeException("403 Forbidden");
        })).isEqualTo("good");
    }

    @Test
    void failureWithoutCachePropagates() {
        assertThatThrownBy(() -> cache.get("missing", TTL, () -> {
            throw new RuntimeException("403 Forbidden");
        })).isInstanceOf(RuntimeException.class).hasMessageContaining("403");
    }

    @Test
    void nullResultIsNotCached() {
        AtomicInteger loads = new AtomicInteger();
        assertThat(cache.get("k", TTL, () -> {
            loads.incrementAndGet();
            return null;
        })).isNull();
        assertThat(cache.get("k", TTL, () -> "v" + loads.incrementAndGet())).isEqualTo("v2");
    }
}
