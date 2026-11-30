package disscount.shared.photo;

import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import disscount.shared.errors.ServiceUnavailableException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PhotoDecodeLimiterTest {

    private final ExecutorService pool = Executors.newFixedThreadPool(8);

    @AfterEach
    void tearDown() {
        pool.shutdownNow();
    }

    @Test
    void refusesWhenEveryPermitIsHeldPastTheWaitAndServesAgainOnceOneFrees() throws Exception {
        PhotoDecodeLimiter limiter = new PhotoDecodeLimiter(1, Duration.ofMillis(50));
        CountDownLatch holding = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);

        Future<String> held = pool.submit(() -> limiter.run(() -> {
            holding.countDown();
            await(release);
            return "first";
        }));
        assertThat(holding.await(5, TimeUnit.SECONDS)).isTrue();

        assertThatThrownBy(() -> limiter.run(() -> "second"))
                .isInstanceOf(ServiceUnavailableException.class)
                .hasMessage("error.cardPhoto.busy");

        release.countDown();
        assertThat(held.get(5, TimeUnit.SECONDS)).isEqualTo("first");
        assertThat(limiter.run(() -> "third")).isEqualTo("third");
    }

    @Test
    void neverRunsMoreDecodesAtOnceThanItHasPermits() throws Exception {
        PhotoDecodeLimiter limiter = new PhotoDecodeLimiter(2, Duration.ofSeconds(5));
        AtomicInteger running = new AtomicInteger();
        AtomicInteger mostAtOnce = new AtomicInteger();
        CountDownLatch bothPermitsTaken = new CountDownLatch(2);
        CountDownLatch release = new CountDownLatch(1);

        Future<?>[] decodes = new Future<?>[8];
        for (int i = 0; i < decodes.length; i++) {
            decodes[i] = pool.submit(() -> limiter.run(() -> {
                mostAtOnce.accumulateAndGet(running.incrementAndGet(), Math::max);
                bothPermitsTaken.countDown();
                await(release);
                return running.decrementAndGet();
            }));
        }

        assertThat(bothPermitsTaken.await(5, TimeUnit.SECONDS)).isTrue();
        release.countDown();
        for (Future<?> decode : decodes) decode.get(10, TimeUnit.SECONDS);

        assertThat(mostAtOnce.get()).isEqualTo(2);
    }

    @Test
    void aFailedDecodeGivesItsPermitBack() {
        PhotoDecodeLimiter limiter = new PhotoDecodeLimiter(1, Duration.ZERO);

        assertThatThrownBy(() -> limiter.run(() -> {
            throw new IllegalStateException("broken");
        })).isInstanceOf(IllegalStateException.class);

        assertThat(limiter.run(() -> "next")).isEqualTo("next");
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await(5, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
