package disscount.shared.photo;

import java.time.Duration;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

import org.springframework.stereotype.Component;

import disscount.shared.errors.ServiceUnavailableException;

/**
 * One decoded photo holds up to about 100 MB of heap, and the backend exits on OutOfMemoryError in a 1536 MB
 * container, so every decode and render waits for one of a few shared permits or is refused with a 503.
 */
@Component
public class PhotoDecodeLimiter {

    static final int MAX_CONCURRENT_DECODES = 4;
    static final Duration MAX_WAIT = Duration.ofSeconds(2);

    private final Semaphore permits;
    private final Duration maxWait;

    public PhotoDecodeLimiter() {
        this(MAX_CONCURRENT_DECODES, MAX_WAIT);
    }

    public PhotoDecodeLimiter(int permits, Duration maxWait) {
        this.permits = new Semaphore(permits, true);
        this.maxWait = maxWait;
    }

    /** Never nest: a decode that runs another through here takes two permits and can refuse itself. */
    public <T> T run(Supplier<T> decode) {
        acquire();
        try {
            return decode.get();
        } finally {
            permits.release();
        }
    }

    private void acquire() {
        try {
            if (permits.tryAcquire(maxWait.toMillis(), TimeUnit.MILLISECONDS)) return;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        throw new ServiceUnavailableException("error.cardPhoto.busy");
    }
}
