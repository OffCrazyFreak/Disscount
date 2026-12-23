package pingai.digitalcard.photo;

import pingai.shared.BackgroundWork;
import pingai.shared.photo.PhotoStore;
import pingai.shared.photo.PhotoStoreConfig;
import org.springframework.beans.factory.annotation.Qualifier;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

import java.util.Collection;
import java.util.List;
import java.util.Objects;

@Service
@RequiredArgsConstructor
public class PhotoCleanupService {

    private static final int BATCH = 200;

    private static final Logger log = LoggerFactory.getLogger(PhotoCleanupService.class);

    private final PhotoCleanupRepository repository;
    private final DigitalCardPhotoRepository photoRepository;
    @Qualifier(PhotoStoreConfig.CARD_PHOTOS)
    private final PhotoStore photoStore;
    private final BackgroundWork background;

    /** Joins the caller's transaction, so the queue row commits or rolls back with the row delete. */
    public void enqueueKey(String key) {
        enqueue(key, false);
    }

    /** Call before deleting the photo rows under the prefix, so a store that is off can still see them. */
    public void enqueuePrefix(String prefix) {
        if (!photoStore.enabled() && !photoRepository.anyKeyStartsWith(prefix)) return;
        enqueue(prefix, true);
    }

    /** Always queued: an erased account must also reach objects a failed discard orphaned without a row. */
    public void enqueueErasure(String prefix) {
        enqueue(prefix, true);
    }

    /** Scheduled sweep for rows whose first attempt failed or never ran (crash, storage outage); tries each row once. */
    public void retryPending() {
        if (!photoStore.enabled()) return;

        List<PhotoCleanup> page = repository.findOldest(PageRequest.of(0, BATCH));
        while (!page.isEmpty()) {
            page.forEach(this::attempt);

            PhotoCleanup last = page.getLast();
            page = repository.findOldestAfter(last.getCreatedAt(), last.getId(), PageRequest.of(0, BATCH));
        }
    }

    /** PhotoKeys gives every upload fresh keys, but a queued delete of a just stored key must never fire. */
    public void cancelKeys(Collection<String> keys) {
        List<String> real = keys.stream().filter(Objects::nonNull).toList();
        if (!real.isEmpty()) repository.removePendingKeys(real);
    }

    private void enqueue(String keyOrPrefix, boolean prefix) {
        PhotoCleanup row = repository.save(PhotoCleanup.builder().keyOrPrefix(keyOrPrefix).prefix(prefix).build());
        background.afterCommit(() -> attempt(row));
    }

    private void attempt(PhotoCleanup row) {
        // Without storage nothing was deleted, so the row must stay for when it is configured.
        if (!photoStore.enabled()) return;

        try {
            // Last line of defence if a cancel lost a race: a key a live row points at is never deleted.
            if (!row.isPrefix() && photoRepository.isKeyReferenced(row.getKeyOrPrefix())) {
                repository.removeById(row.getId());
                return;
            }

            if (row.isPrefix()) {
                photoStore.deletePrefix(row.getKeyOrPrefix());
            } else {
                photoStore.delete(row.getKeyOrPrefix());
            }
            repository.removeById(row.getId());
        } catch (RuntimeException e) {
            log.warn("Photo cleanup will be retried: {}", e.getMessage());
        }
    }
}
