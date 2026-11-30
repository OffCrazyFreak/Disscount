package disscount.productimage;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.UUID;

import disscount.productimage.ProductImageDtos.ProductImagesDto;
import disscount.productimage.render.ProductImageRendering;
import disscount.productimage.render.ProductImageRendering.RenderedFiles;
import disscount.shared.Timestamps;
import disscount.shared.errors.UserLimit;
import disscount.shared.photo.PhotoBytes;
import disscount.shared.photo.ValidatedPhoto;
import disscount.user.ActiveUsers;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** The short write of a product photo upload, run once its files are stored: no decode happens in here. */
@Component
@RequiredArgsConstructor
@Transactional(readOnly = true)
class ProductImageUploadWriter {

    // Owner decision on the 2026-11-29 audit, so one person with a fresh second account cannot verify their own photo.
    static final Duration MIN_CONFIRMER_ACCOUNT_AGE = Duration.ofDays(7);

    private final ProductImageRepository images;
    private final ProductImageSetRepository sets;
    private final ProductImageRendering rendering;
    private final ProductImageViews views;
    private final ProductImageRemoval removal;
    private final ActiveUsers activeUsers;

    /**
     * Confirms another user's unconfirmed photo of the product, as two people photographed what one page showed, once
     * the uploader's account is at least {@link #MIN_CONFIRMER_ACCOUNT_AGE} old.
     */
    @Transactional
    public ProductImagesDto save(UUID userId, String ean, ValidatedPhoto photo, String originalKey, RenderedFiles files) {
        activeUsers.lockActive(userId);

        boolean admin = activeUsers.isActiveAdmin(userId);
        if (!admin) {
            requireRoomForPhoto(userId, ean);
        }
        // Again here, as an admin may have deleted the same photo while this one was decoding.
        removal.requireNotDeleted(photo.bytes());

        ProductImageSet set = sets.findById(ean).orElseGet(() -> sets.save(ProductImageSet.builder().ean(ean).build()));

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
        rendering.attach(image, files);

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

    /**
     * Binding only under the uploader's row lock, or two uploads at a cap both see room. Removed and hidden photos
     * still count, so an admin taking spam down does not hand its uploader room for more.
     */
    public void requireRoomForPhoto(UUID userId, String ean) {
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
}
