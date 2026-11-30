package disscount.productimage;

import java.io.IOException;
import java.io.InputStream;
import java.util.UUID;

import disscount.productimage.render.ProductImageRendering;
import disscount.shared.AfterCommit;
import disscount.shared.errors.BadRequestException;
import disscount.shared.photo.PhotoBytes;
import disscount.shared.photo.PhotoStore;
import disscount.shared.photo.PhotoStoreConfig;
import disscount.shared.errors.ServiceUnavailableException;
import disscount.shared.photo.StoredPhoto;
import disscount.shared.Timestamps;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Removes a photo's files but keeps the row, whose fingerprint and Open Food Facts key stop it returning. */
@Component
@RequiredArgsConstructor
class ProductImageRemoval {

    private static final Logger log = LoggerFactory.getLogger(ProductImageRemoval.class);

    private final ProductImageRepository images;
    private final ProductImageReportRepository reports;
    private final ProductImageRendering rendering;
    @Qualifier(PhotoStoreConfig.PRODUCT_ORIGINALS)
    private final PhotoStore originals;

    /** Runs inside the caller's transaction. */
    void delete(UUID adminId, ProductImage image) {
        // Without the folder the original can be neither fingerprinted nor deleted.
        if (image.getOriginalKey() != null && !originals.enabled()) {
            throw new ServiceUnavailableException("error.productImage.unavailable");
        }
        if (image.getContentSha256() == null) image.setContentSha256(fingerprintOfOriginal(image.getOriginalKey()));

        String full = image.getFullKey();
        String thumb = image.getThumbKey();
        String small = image.getSmallKey();
        String original = image.getOriginalKey();

        image.setStatus(ImageStatus.HIDDEN);
        image.setHiddenReason(HiddenReason.ADMIN);
        image.setDeletedAt(Timestamps.nowUtc());
        image.setDeletedById(adminId);
        image.setFullKey(null);
        image.setThumbKey(null);
        image.setSmallKey(null);
        image.setFullWidth(null);
        image.setFullHeight(null);
        image.setOriginalKey(null);
        image.setRenderedAt(null);
        image.setReportCount(0);
        image.setFlaggedAt(null);
        images.save(image);
        reports.deleteByImageId(image.getId());

        rendering.dropFiles(full, thumb, small);
        if (original != null) AfterCommit.run(() -> deleteOriginal(original));
    }

    /** Fails the erasure if it cannot, as a logged failure after commit would leave the most personal file behind. */
    void eraseOriginal(String key) {
        if (key == null) return;
        if (!originals.enabled()) throw new ServiceUnavailableException("error.productImage.unavailable");
        originals.delete(key);
    }

    /**
     * The hash is of the cleaned copy, so metadata changes do not get a copy through. Its own transaction, because the
     * upload calls it outside one, where the read would otherwise keep its connection until the upload returns.
     */
    @Transactional(readOnly = true)
    public void requireNotDeleted(byte[] cleaned) {
        if (images.existsByContentSha256AndDeletedAtIsNotNull(PhotoBytes.sha256(cleaned))) {
            throw new BadRequestException("error.productImage.deleted");
        }
    }

    private String fingerprintOfOriginal(String originalKey) {
        if (originalKey == null) return null;
        return originals.get(originalKey).map(stored -> {
            try (StoredPhoto photo = stored; InputStream in = photo.stream()) {
                return PhotoBytes.sha256(in.readAllBytes());
            } catch (IOException e) {
                // Deleting without the fingerprint would let the same file be uploaded again.
                throw new IllegalStateException("Could not fingerprint the original before deleting it", e);
            }
        }).orElse(null);
    }

    private void deleteOriginal(String key) {
        try {
            originals.delete(key);
        } catch (RuntimeException e) {
            log.warn("Could not delete the original of a deleted product photo {}", key, e);
        }
    }
}
