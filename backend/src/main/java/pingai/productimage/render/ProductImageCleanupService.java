package pingai.productimage.render;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

import pingai.productimage.ProductImageRepository;
import pingai.shared.BackgroundWork;
import pingai.shared.photo.PhotoStore;
import pingai.shared.photo.PhotoStoreConfig;
import lombok.RequiredArgsConstructor;

/** Deletes dropped public photo files, and keeps trying, because a deleted photo must not stay reachable. */
@Service
@RequiredArgsConstructor
public class ProductImageCleanupService {

    private static final int BATCH = 200;

    private static final Logger log = LoggerFactory.getLogger(ProductImageCleanupService.class);

    private final ProductImageCleanupRepository repository;
    private final ProductImageRepository images;
    @Qualifier(PhotoStoreConfig.PRODUCT_PHOTOS)
    private final PhotoStore store;
    private final BackgroundWork background;

    /** Joins the caller's transaction, so the queue row commits or rolls back with the photo change. */
    void enqueue(String key) {
        ProductImageCleanup row = repository.save(new ProductImageCleanup(key));
        background.afterCommit(() -> attempt(row));
    }

    /** For rows whose first attempt failed or never ran; tries each row once. */
    public void retryPending() {
        if (!store.enabled()) return;

        List<ProductImageCleanup> page = repository.findOldest(PageRequest.of(0, BATCH));
        while (!page.isEmpty()) {
            page.forEach(this::attempt);

            ProductImageCleanup last = page.getLast();
            page = repository.findOldestAfter(last.getCreatedAt(), last.getId(), PageRequest.of(0, BATCH));
        }
    }

    private void attempt(ProductImageCleanup row) {
        // Without storage nothing was deleted, so the row must stay for when it is configured.
        if (!store.enabled()) return;

        try {
            // Keys follow the content, so a later photo may use the file again.
            if (!images.anyRowPointsAt(row.getFileKey())) store.delete(row.getFileKey());
            repository.removeById(row.getId());
        } catch (RuntimeException e) {
            log.warn("Product photo file cleanup will be retried: {}", e.getMessage());
        }
    }
}
