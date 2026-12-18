package com.pesekatesh.poker.online;

import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Map;

/** Kufizues të thjeshtë të shpejtësisë; pa varësi, me kohë të dhënë që testohen me orë të rreme. */
final class RateLimits {

    private RateLimits() {}

    /** Kovë me shenja: lejon një rafal të vogël, pastaj një ritëm të vazhdueshëm */
    static final class TokenBucket {
        private final double capacity;
        private final double perMs;
        private double tokens;
        private long last = -1;

        TokenBucket(int capacity, double perSecond) {
            this.capacity = capacity;
            this.perMs = perSecond / 1000.0;
            this.tokens = capacity;
        }

        synchronized boolean tryTake(long now) {
            if (last >= 0) tokens = Math.min(capacity, tokens + (now - last) * perMs);
            last = now;
            if (tokens < 1) return false;
            tokens -= 1;
            return true;
        }
    }

    /** Të shumtën `max` ngjarje për çelës në dritaren e dhënë */
    static final class SlidingWindow {
        private final int max;
        private final long windowMs;
        private final Map<String, ArrayDeque<Long>> hits = new HashMap<>();

        SlidingWindow(int max, long windowMs) {
            this.max = max;
            this.windowMs = windowMs;
        }

        synchronized boolean allow(String key, long now) {
            ArrayDeque<Long> times = hits.computeIfAbsent(key, k -> new ArrayDeque<>());
            while (!times.isEmpty() && now - times.peekFirst() >= windowMs) times.pollFirst();
            if (times.size() >= max) return false;
            times.addLast(now);
            return true;
        }

        /** Heq çelësat që s'kanë më ngjarje në dritare, që harta të mos rritet pa fund */
        synchronized void sweep(long now) {
            hits.values().removeIf(times -> {
                while (!times.isEmpty() && now - times.peekFirst() >= windowMs) times.pollFirst();
                return times.isEmpty();
            });
        }
    }
}
