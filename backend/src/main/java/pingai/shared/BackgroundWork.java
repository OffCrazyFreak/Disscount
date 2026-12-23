package pingai.shared;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Lost at a restart or in a flood, so give it only work that a scheduled job repeats or nobody misses. */
@Component
public class BackgroundWork {

    private static final Logger log = LoggerFactory.getLogger(BackgroundWork.class);

    private static final int MAX_WAITING = 1_000;
    private static final int SHUTDOWN_SECONDS = 5;

    private final Executor executor;

    /** With no threads the work runs in the caller, which tests use to see its result at once. */
    public BackgroundWork(@Value("${background-work.threads:2}") int threads) {
        this.executor = threads == 0 ? Runnable::run
                : new ThreadPoolExecutor(threads, threads, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(MAX_WAITING),
                        BackgroundWork::daemon);
    }

    /** On other threads, as a request keeps its connection until its callbacks end and a second one can stall the pool. */
    public void afterCommit(Runnable work) {
        AfterCommit.run(() -> start(work));
    }

    private void start(Runnable work) {
        try {
            executor.execute(() -> safely(work));
        } catch (RejectedExecutionException full) {
            log.warn("Background work skipped, too much is waiting");
        }
    }

    // A waiting thread must not keep a finished one-shot command, such as the erasure replay, from exiting.
    private static Thread daemon(Runnable work) {
        Thread thread = new Thread(work, "background-work");
        thread.setDaemon(true);
        return thread;
    }

    private static void safely(Runnable work) {
        try {
            work.run();
        } catch (RuntimeException e) {
            log.warn("Background work failed: {}", e.getMessage());
        }
    }

    @PreDestroy
    void finish() throws InterruptedException {
        if (!(executor instanceof ExecutorService service)) return;

        service.shutdown();
        if (!service.awaitTermination(SHUTDOWN_SECONDS, TimeUnit.SECONDS)) service.shutdownNow();
    }
}
