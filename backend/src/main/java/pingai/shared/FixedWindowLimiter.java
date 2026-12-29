package pingai.shared;

import java.time.Clock;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.scheduling.annotation.Scheduled;

import pingai.shared.errors.TooManyRequestsException;

public class FixedWindowLimiter {

    private record Window(long startedAt, int count) {}

    private final ConcurrentHashMap<Object, Window> windows = new ConcurrentHashMap<>();
    private final int maxPerWindow;
    private final long windowMillis;
    private final String messageCode;
    private final Clock clock;

    public FixedWindowLimiter(int maxPerWindow, long windowMillis, String messageCode, Clock clock) {
        this.maxPerWindow = maxPerWindow;
        this.windowMillis = windowMillis;
        this.messageCode = messageCode;
        this.clock = clock;
    }

    /** Counts one call for the key, a user id or a visitor's network, and throws a 429 past the limit. */
    public void check(Object key) {
        long now = clock.millis();
        long[] retryAfterMillis = {0};

        windows.compute(key, (same, window) -> {
            if (window == null || now - window.startedAt() >= windowMillis) {
                return new Window(now, 1);
            }
            if (window.count() >= maxPerWindow) {
                retryAfterMillis[0] = windowMillis - (now - window.startedAt());
                return window;
            }
            return new Window(window.startedAt(), window.count() + 1);
        });

        if (retryAfterMillis[0] > 0) {
            long seconds = Math.max(1, (retryAfterMillis[0] + 999) / 1000);
            throw new TooManyRequestsException(messageCode, seconds);
        }
    }

    // Expired windows would otherwise stay in memory for everyone who ever called.
    @Scheduled(fixedDelay = 300_000)
    public void sweep() {
        long now = clock.millis();
        windows.entrySet().removeIf(e -> now - e.getValue().startedAt() >= windowMillis);
    }
}
