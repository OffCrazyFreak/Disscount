package disscount.shared.photo;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.IntSupplier;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;

/** One permit and a count of every caller that reached it, so a test knows when its uploads are all queued. */
public class CountingDecodeLimiter extends PhotoDecodeLimiter {

    private final AtomicInteger arrived = new AtomicInteger();
    private final List<Integer> probedAtArrival = new CopyOnWriteArrayList<>();
    private volatile IntSupplier probe = () -> 0;

    public CountingDecodeLimiter() {
        super(1, Duration.ofSeconds(30));
    }

    @Override
    public <T> T run(Supplier<T> decode) {
        probedAtArrival.add(probe.getAsInt());
        arrived.incrementAndGet();
        return super.run(decode);
    }

    public void reset() {
        arrived.set(0);
        probedAtArrival.clear();
        probe = () -> 0;
    }

    /** Sampled by every caller as it reaches the limiter, such as the connections its thread's request holds. */
    public void probeOnArrival(IntSupplier probe) {
        this.probe = probe;
    }

    public List<Integer> probedAtArrival() {
        return List.copyOf(probedAtArrival);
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
