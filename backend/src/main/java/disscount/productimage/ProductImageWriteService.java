package disscount.productimage;

import java.util.UUID;

import disscount.config.UploadLimitConfig;
import disscount.productimage.ProductImageDtos.ProductImagesDto;
import disscount.productimage.render.ProductImageRendering;
import disscount.productimage.render.ProductImageRendering.RenderedFiles;
import disscount.shared.FixedWindowLimiter;
import disscount.shared.errors.NotFoundException;
import disscount.shared.photo.PhotoBytes;
import disscount.shared.photo.PhotoStore;
import disscount.shared.photo.PhotoStoreConfig;
import disscount.shared.photo.PhotoValidator;
import disscount.shared.errors.ServiceUnavailableException;
import disscount.shared.Timestamps;
import disscount.shared.photo.ValidatedPhoto;
import disscount.user.ActiveUsers;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
class ProductImageWriteService {

    private static final Logger log = LoggerFactory.getLogger(ProductImageWriteService.class);

    private final ProductImageRepository images;
    private final ProductImageSetRepository sets;
    private final ProductImageReportRepository reports;
    @Qualifier(PhotoStoreConfig.PRODUCT_PHOTOS)
    private final PhotoStore store;
    @Qualifier(PhotoStoreConfig.PRODUCT_ORIGINALS)
    private final PhotoStore originals;
    private final PhotoValidator validator;
    @Qualifier(UploadLimitConfig.PRODUCT_PHOTOS)
    private final FixedWindowLimiter limiter;
    private final ProductImageRendering rendering;
    private final ProductImageRemoval removal;
    private final ProductImageUploadWriter writer;
    private final ActiveUsers activeUsers;

    /** Decodes and renders outside any transaction, so an upload waiting on the decode limiter holds no connection. */
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public ProductImagesDto upload(UUID userId, String requestedEan, MultipartFile file) {
        String ean = ProductImageQueryService.canonicalEan(requestedEan);
        requireStorage();
        activeUsers.requireActive(userId);

        // Refuses a capped user before any decode; the writer checks the quotas again under the row lock.
        if (!activeUsers.isActiveAdmin(userId)) {
            limiter.check(userId);
            writer.requireRoomForPhoto(userId, ean);
        }

        ValidatedPhoto photo = validator.validate(PhotoBytes.read(file));
        removal.requireNotDeleted(photo.bytes());

        String originalKey = PhotoStoreConfig.ORIGINALS_FOLDER + "/" + ean + "/" + UUID.randomUUID() + ".jpg";
        RenderedFiles files = null;
        try {
            originals.put(originalKey, photo.bytes(), photo.contentType());
            files = rendering.renderUpload(ean, photo.bytes());
            return writer.save(userId, ean, photo, originalKey, files);
        } catch (RuntimeException e) {
            // Erasure finds files through their rows, so a file whose row never committed would never be deleted.
            discard(originalKey, files);
            throw e;
        }
    }

    /** One report per user and photo; repeating it is not an error. */
    @Transactional
    public void report(UUID userId, UUID imageId) {
        activeUsers.lockActive(userId);
        ProductImage image = images.findById(imageId)
                .filter(i -> i.getStatus() != ImageStatus.HIDDEN && i.getStatus() != ImageStatus.CANDIDATE)
                .orElseThrow(() -> new NotFoundException("error.productImage.notFound"));
        if (reports.existsByImageIdAndUserId(imageId, userId)) return;

        reports.save(new ProductImageReport(imageId, userId));
        image.setReportCount(image.getReportCount() + 1);
        image.setFlaggedAt(Timestamps.nowUtc());
        images.save(image);

        sets.findById(image.getEan()).ifPresent(set -> {
            set.setNeedsReview(true);
            sets.save(set);
        });
    }

    private void discard(String originalKey, RenderedFiles files) {
        try {
            if (!images.anyRowPointsAt(originalKey)) originals.delete(originalKey);
            if (files != null) rendering.discardUpload(files);
        } catch (RuntimeException e) {
            log.warn("Could not remove the files of a failed product photo upload: {}", e.getMessage());
        }
    }

    private void requireStorage() {
        if (!store.enabled() || !originals.enabled()) {
            throw new ServiceUnavailableException("error.productImage.unavailable");
        }
    }
}
