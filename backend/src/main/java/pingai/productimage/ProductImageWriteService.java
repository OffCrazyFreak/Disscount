package pingai.productimage;

import java.util.UUID;

import pingai.config.UploadLimitConfig;
import pingai.productimage.ProductImageDtos.ProductImagesDto;
import pingai.productimage.catalog.Barcodes;
import pingai.productimage.render.ProductImageRendering;
import pingai.productimage.render.ProductImageRendering.RenderedFiles;
import pingai.shared.FixedWindowLimiter;
import pingai.shared.errors.NotFoundException;
import pingai.shared.photo.PhotoBytes;
import pingai.shared.photo.PhotoStore;
import pingai.shared.photo.PhotoStoreConfig;
import pingai.shared.photo.PhotoValidator;
import pingai.shared.errors.ServiceUnavailableException;
import pingai.shared.Timestamps;
import pingai.shared.photo.ValidatedPhoto;
import pingai.user.ActiveUsers;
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

        String originalKey = PhotoStoreConfig.ORIGINALS_FOLDER + "/" + Barcodes.storageFolder(ean) + "/" + UUID.randomUUID() + ".jpg";
        RenderedFiles files = null;
        try {
            originals.put(originalKey, photo.bytes(), photo.contentType());
            files = rendering.renderUpload(ean, photo.bytes());
            return writer.save(userId, ean, photo, originalKey, files);
        } catch (RuntimeException | Error e) {
            // Erasure finds files through their rows, so a file whose row never committed would never be deleted.
            discardOriginal(originalKey);
            if (files != null) rendering.discardUpload(files);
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

    private void discardOriginal(String originalKey) {
        try {
            if (!images.anyRowPointsAt(originalKey)) originals.delete(originalKey);
        } catch (RuntimeException e) {
            log.warn("Could not remove the original of a failed product photo upload: {}", e.getMessage());
        }
    }

    private void requireStorage() {
        if (!store.enabled() || !originals.enabled()) {
            throw new ServiceUnavailableException("error.productImage.unavailable");
        }
    }
}
