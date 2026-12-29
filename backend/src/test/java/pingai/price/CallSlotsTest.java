package pingai.price;

import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import pingai.shared.errors.TooManyRequestsException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CallSlotsTest {

    private final ExecutorService callers = Executors.newFixedThreadPool(2);

    @AfterEach
    void stopCallers() {
        callers.shutdownNow();
    }

    @Test
    void aCallWaitsForAFreeSlotAndRuns() throws Exception {
        CallSlots slots = new CallSlots(1, Duration.ofSeconds(5));
        CountDownLatch holding = new CountDownLatch(1);
        CountDownLatch finish = new CountDownLatch(1);

        Future<String> first = callers.submit(() -> slots.run(() -> {
            holding.countDown();
            await(finish);
            return "first";
        }));
        holding.await(5, TimeUnit.SECONDS);

        Future<String> second = callers.submit(() -> slots.run(() -> "second"));
        Thread.sleep(200);
        assertThat(second.isDone()).isFalse();
        finish.countDown();

        assertThat(first.get(5, TimeUnit.SECONDS)).isEqualTo("first");
        assertThat(second.get(5, TimeUnit.SECONDS)).isEqualTo("second");
    }

    @Test
    void aCallThatWaitsTooLongIsTurnedAwayAndFreesNothing() throws Exception {
        CallSlots slots = new CallSlots(1, Duration.ofMillis(50));
        CountDownLatch holding = new CountDownLatch(1);
        CountDownLatch finish = new CountDownLatch(1);

        Future<String> first = callers.submit(() -> slots.run(() -> {
            holding.countDown();
            await(finish);
            return "first";
        }));
        holding.await(5, TimeUnit.SECONDS);

        assertThatThrownBy(() -> slots.run(() -> "late"))
                .isInstanceOfSatisfying(TooManyRequestsException.class,
                        busy -> assertThat(busy.getRetryAfterSeconds()).isEqualTo(CallSlots.RETRY_AFTER_SECONDS));

        finish.countDown();
        assertThat(first.get(5, TimeUnit.SECONDS)).isEqualTo("first");
        assertThat(slots.run(() -> "after")).isEqualTo("after");
    }

    @Test
    void aSecondLocalRankingCannotOccupyTheRemainingSearchSlot() throws Exception {
        PricePageSlots slots = new PricePageSlots();
        CountDownLatch holding = new CountDownLatch(1);
        CountDownLatch finish = new CountDownLatch(1);
        Future<String> first = callers.submit(() -> slots.search(true, () -> {
            holding.countDown();
            await(finish);
            return "first";
        }));
        try {
            assertThat(holding.await(5, TimeUnit.SECONDS)).isTrue();
            assertThat(slots.search(false, () -> "plain")).isEqualTo("plain");
            assertThatThrownBy(() -> slots.search(true, () -> "second"))
                    .isInstanceOf(TooManyRequestsException.class);
        } finally {
            finish.countDown();
        }
        assertThat(first.get(5, TimeUnit.SECONDS)).isEqualTo("first");
    }

    @Test
    void aFailingCallGivesItsSlotBack() {
        CallSlots slots = new CallSlots(1, Duration.ofMillis(50));

        assertThatThrownBy(() -> slots.run(() -> {
            throw new IllegalStateException("boom");
        })).isInstanceOf(IllegalStateException.class);

        assertThat(slots.run(() -> "next")).isEqualTo("next");
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await(5, TimeUnit.SECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        }
    }
}
