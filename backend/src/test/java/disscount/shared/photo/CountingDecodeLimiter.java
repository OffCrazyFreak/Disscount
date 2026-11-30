package disscount.shared.photo;

import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;

/** One permit and a count of every caller that reached it, so a test knows when its uploads are all queued. */
public class CountingDecodeLimiter extends PhotoDecodeLimiter {

    private final AtomicInteger arrived = new AtomicInteger();

    public CountingDecodeLimiter() {
        super(1, Duration.ofSeconds(30));
    }

    @Override
    public <T> T run(Supplier<T> decode) {
        arrived.incrementAndGet();
        return super.run(decode);
    }

    public void reset() {
        arrived.set(0);
    }

    /** Takes the one permit on another thread and keeps it until {@code release} opens. */
    public Future<?> holdPermit(ExecutorService pool, CountDownLatch release) throws InterruptedException {
        CountDownLatch held = new CountDownLatch(1);
        Future<?> holder = pool.submit(() -> run(() -> {
            held.countDown();
            try {
                return release.await(30, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return false;
            }
        }));
        assertThat(held.await(5, TimeUnit.SECONDS)).isTrue();
        return holder;
    }

    public void awaitArrivals(int expected) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (arrived.get() < expected) {
            assertThat(System.nanoTime()).as("callers reaching the decode limiter").isLessThan(deadline);
            Thread.sleep(10);
        }
    }
}
