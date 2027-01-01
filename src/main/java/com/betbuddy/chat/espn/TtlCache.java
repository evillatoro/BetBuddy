package com.betbuddy.chat.espn;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * Small in-memory TTL cache. On loader failure (e.g. ESPN/Akamai 403)
 * a stale entry is served instead of propagating the error, so an
 * upstream outage degrades to slightly old data rather than 500s.
 * With no cached entry the failure propagates as before.
 */
public class TtlCache<V> {

    private record Entry<V>(V value, Instant storedAt) {
    }

    private final ConcurrentHashMap<String, Entry<V>> entries = new ConcurrentHashMap<>();
    private final Supplier<Instant> clock;

    public TtlCache() {
        this(Instant::now);
    }

    TtlCache(Supplier<Instant> clock) {
        this.clock = clock;
    }

    public V get(String key, Duration ttl, Supplier<V> loader) {
        Entry<V> cached = entries.get(key);
        Instant now = clock.get();
        if (cached != null && cached.storedAt().plus(ttl).isAfter(now)) {
            return cached.value();
        }
        try {
            V fresh = loader.get();
            if (fresh != null) {
                entries.put(key, new Entry<>(fresh, now));
            }
            return fresh;
        } catch (RuntimeException e) {
            if (cached != null) {
                return cached.value();
            }
            throw e;
        }
    }
}
