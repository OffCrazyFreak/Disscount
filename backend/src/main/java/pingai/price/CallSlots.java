package pingai.price;

import java.time.Duration;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

import pingai.shared.errors.TooManyRequestsException;

/**
 * At most a few calls of one kind at once: the next ones wait a moment in arrival order, then get a 429 (Sentry
 * DISSCOUNT-BACKEND-M). Controllers run it before the service, so a waiting call holds no database connection.
 */
public final class CallSlots {

    static final long RETRY_AFTER_SECONDS = 5;

    private final Semaphore slots;
    private final long waitMillis;

    CallSlots(int count, Duration wait) {
        this.slots = new Semaphore(count, true);
        this.waitMillis = wait.toMillis();
    }

    public <T> T run(Supplier<T> call) {
        if (!acquire()) {
            throw new TooManyRequestsException("error.prices.busy", RETRY_AFTER_SECONDS, "prices.no-free-slot");
        }

        try {
            return call.get();
        } finally {
            slots.release();
        }
    }

    int waiting() {
        return slots.getQueueLength();
    }

    private boolean acquire() {
        try {
            return slots.tryAcquire(waitMillis, TimeUnit.MILLISECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return false;
        }
    }
}
