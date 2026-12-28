package pingai.shared;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class BackgroundWorkTest {

    @Test
    void theCallerGoesOnWhileTheWorkRuns() throws Exception {
        BackgroundWork background = new BackgroundWork(1);
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(1);

        background.afterCommit(() -> {
            await(release);
            done.countDown();
        });

        assertThat(done.getCount()).isOne();
        release.countDown();
        assertThat(done.await(5, TimeUnit.SECONDS)).isTrue();
        background.finish();
    }

    @Test
    void aFailureLeavesTheThreadForTheNextWork() throws Exception {
        BackgroundWork background = new BackgroundWork(1);
        CountDownLatch done = new CountDownLatch(1);

        background.afterCommit(() -> {
            throw new IllegalStateException("storage down");
        });
        background.afterCommit(done::countDown);

        assertThat(done.await(5, TimeUnit.SECONDS)).isTrue();
        background.finish();
    }

    @Test
    void anIdleThreadNeverKeepsAFinishedCommandAlive() throws Exception {
        BackgroundWork background = new BackgroundWork(1);
        CompletableFuture<Boolean> isDaemon = new CompletableFuture<>();

        background.afterCommit(() -> isDaemon.complete(Thread.currentThread().isDaemon()));

        assertThat(isDaemon.get(5, TimeUnit.SECONDS)).isTrue();
        background.finish();
    }

    @Test
    void aShutdownWaitsForTheWorkAlreadyStarted() throws Exception {
        BackgroundWork background = new BackgroundWork(1);
        AtomicBoolean finished = new AtomicBoolean();

        background.afterCommit(() -> {
            sleep();
            finished.set(true);
        });
        background.finish();

        assertThat(finished).isTrue();
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await(5, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static void sleep() {
        try {
            Thread.sleep(200);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
