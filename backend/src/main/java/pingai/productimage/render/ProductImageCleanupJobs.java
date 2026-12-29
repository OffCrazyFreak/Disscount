package pingai.productimage.render;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import lombok.RequiredArgsConstructor;

@Component
@RequiredArgsConstructor
class ProductImageCleanupJobs {

    private final ProductImageCleanupService cleanup;

    @Scheduled(fixedDelay = 900_000, initialDelay = 60_000)
    public void retryCleanup() {
        cleanup.retryPending();
    }
}
