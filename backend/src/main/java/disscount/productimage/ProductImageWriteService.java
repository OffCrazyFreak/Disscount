package disscount.productimage;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.UUID;

import disscount.config.UploadLimitConfig;
import disscount.productimage.ProductImageDtos.ProductImagesDto;
import disscount.productimage.render.ProductImageRendering;
import disscount.shared.AfterRollback;
import disscount.shared.errors.BadRequestException;
import disscount.shared.FixedWindowLimiter;
import disscount.shared.errors.NotFoundException;
import disscount.shared.photo.PhotoBytes;
import disscount.shared.photo.PhotoStore;
import disscount.shared.photo.PhotoStoreConfig;
import disscount.shared.photo.PhotoValidator;
import disscount.shared.errors.ServiceUnavailableException;
import disscount.shared.errors.UserLimit;
import disscount.shared.Timestamps;
import disscount.shared.photo.ValidatedPhoto;
import disscount.user.ActiveUsers;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
class ProductImageWriteService {

    // Owner decision on the 2026-11-29 audit, so one person with a fresh second account cannot verify their own photo.
    static final Duration MIN_CONFIRMER_ACCOUNT_AGE = Duration.ofDays(7);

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
    private final ProductImageViews views;
    private final ActiveUsers activeUsers;

    /**
     * Confirms another user's unconfirmed photo of the product, as two people photographed what one page showed, once
     * the uploader's account is at least {@link #MIN_CONFIRMER_ACCOUNT_AGE} old.
     */
    @Transactional
    public ProductImagesDto upload(UUID userId, String requestedEan, MultipartFile file) {
        String ean = ProductImageQueryService.canonicalEan(requestedEan);
        requireStorage();
        activeUsers.lockActive(userId);

        boolean admin = activeUsers.isActiveAdmin(userId);
        if (!admin) {
            limiter.check(userId);
            requireRoomForPhoto(userId, ean);
        }

        ValidatedPhoto photo = validator.validate(PhotoBytes.read(file));
        // The renderer reads JPEG and PNG only; the app always sends JPEG for product photos.
        if (!"image/jpeg".equals(photo.contentType())) {
            throw new BadRequestException("error.productImage.jpegOnly");
        }
        removal.requireNotDeleted(photo.bytes());

        ProductImageSet set = sets.findById(ean).orElseGet(() -> sets.save(ProductImageSet.builder().ean(ean).build()));

        String originalKey = PhotoStoreConfig.ORIGINALS_FOLDER + "/" + ean + "/" + UUID.randomUUID() + ".jpg";
        // Erasure finds originals through their row, so one left by a failed upload would never be deleted.
        AfterRollback.run(() -> {
            if (!images.anyRowPointsAt(originalKey)) originals.delete(originalKey);
        });
        originals.put(originalKey, photo.bytes(), photo.contentType());

        ProductImage image = images.save(ProductImage.builder()
                .ean(ean)
                .source(admin ? ImageSource.ADMIN : ImageSource.USER)
                .status(admin ? ImageStatus.VERIFIED : ImageStatus.PENDING)
                .originalKey(originalKey)
                .originalWidth(photo.width())
                .originalHeight(photo.height())
                .contributorId(userId)
                .contentSha256(PhotoBytes.sha256(photo.bytes()))
                .build());
        rendering.render(image);

        if (admin) {
            set.setMainImageId(image.getId());
            set.setPinned(true);
            set.setReviewedAt(Timestamps.nowUtc());
            set.setReviewedById(userId);
        } else {
            if (activeUsers.hasAccountAgeAtLeast(userId, MIN_CONFIRMER_ACCOUNT_AGE)) {
                confirmOthersPending(userId, ean);
            }
            set.setNeedsReview(true);
            if (!mainIsShown(set)) {
                MainPicker.pick(images.findByEanOrderByCreatedAtAsc(ean)).ifPresent(best -> set.setMainImageId(best.getId()));
            }
        }
        sets.save(set);

        return views.publicView(ean, set.getMainImageId(), images.findByEanOrderByCreatedAtAsc(ean));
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

    /**
     * Only under the uploader's row lock, or two uploads at a cap both see room. Removed and hidden photos still
     * count, so an admin taking spam down does not hand its uploader room for more.
     */
    private void requireRoomForPhoto(UUID userId, String ean) {
        LocalDateTime startOfUtcDay = Timestamps.nowUtc().toLocalDate().atStartOfDay();

        UserLimit.PRODUCT_PHOTOS.requireRoomFor(images.countByContributorId(userId), 1);
        UserLimit.PRODUCT_PHOTOS_PER_DAY.requireRoomFor(
                images.countByContributorIdAndCreatedAtGreaterThanEqual(userId, startOfUtcDay), 1);
        UserLimit.PRODUCT_PHOTOS_PER_PRODUCT.requireRoomFor(images.countByContributorIdAndEan(userId, ean), 1);
    }

    private void confirmOthersPending(UUID userId, String ean) {
        for (ProductImage other : images.findByEanAndStatusAndContributorIdNot(ean, ImageStatus.PENDING, userId)) {
            other.setStatus(ImageStatus.VERIFIED);
            other.setConfirmedById(userId);
        }
    }

    private boolean mainIsShown(ProductImageSet set) {
        if (set.getMainImageId() == null) return false;
        return images.findById(set.getMainImageId())
                .map(main -> MainPicker.isShown(main, set.getMainImageId()))
                .orElse(false);
    }

    private void requireStorage() {
        if (!store.enabled() || !originals.enabled()) {
            throw new ServiceUnavailableException("error.productImage.unavailable");
        }
    }
}
