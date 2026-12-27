package pingai.productimage;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDateTime;

import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;

import pingai.productimage.openfoodfacts.OffDatabase;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;

/** The write that moves an imported photo to a new address carries its own conditions, so it needs a real database. */
@MigratedPostgres
@Transactional
class PhotoSourceFollowTest extends FullStackTest {

    private static final String NEW = "https://images.icecat.biz/new.jpg";

    @Autowired ProductImageRepository images;
    @Autowired EntityManager entities;

    @Test
    void onlyAPhotoStillWaitingFollowsItsNewAddress() {
        ProductImage waiting = save("3850000000201", photo().status(ImageStatus.CANDIDATE));
        ProductImage skipped = save("3850000000202",
                photo().status(ImageStatus.HIDDEN).hiddenReason(HiddenReason.JOB_SKIPPED));
        ProductImage rejected = save("3850000000203",
                photo().status(ImageStatus.HIDDEN).hiddenReason(HiddenReason.ADMIN));
        ProductImage copied = save("3850000000204", photo().status(ImageStatus.CANDIDATE).fullKey("full/204"));

        assertThat(follow(waiting)).isOne();
        assertThat(follow(skipped)).isOne();
        assertThat(follow(rejected)).isZero();
        assertThat(follow(copied)).isZero();
        assertThat(images.findById(skipped.getId()).orElseThrow().getStatus()).isEqualTo(ImageStatus.CANDIDATE);
        assertThat(images.findById(rejected.getId()).orElseThrow().getStatus()).isEqualTo(ImageStatus.HIDDEN);
    }

    @Test
    void aNewRevisionNeverBringsBackAPhotoAnAdminRejected() {
        ProductImage skipped = save("3850000000221",
                photo().status(ImageStatus.HIDDEN).hiddenReason(HiddenReason.JOB_SKIPPED).externalRev("3"));
        ProductImage rejected = save("3850000000222",
                photo().status(ImageStatus.HIDDEN).hiddenReason(HiddenReason.ADMIN).externalRev("3"));

        assertThat(followRevision(skipped)).isOne();
        assertThat(followRevision(rejected)).isZero();
        assertThat(images.findById(skipped.getId()).orElseThrow().getExternalRev()).isEqualTo("4");
        assertThat(images.findById(rejected.getId()).orElseThrow().getStatus()).isEqualTo(ImageStatus.HIDDEN);
    }

    private int followRevision(ProductImage image) {
        return images.followRevision(image.getId(), OffDatabase.FOOD, "4", ImageStatus.CANDIDATE, ImageStatus.HIDDEN,
                HiddenReason.JOB_SKIPPED);
    }

    @Test
    void aHostPauseNeverShortensALongerWait() {
        LocalDateTime until = LocalDateTime.of(2026, 12, 27, 12, 15);
        ProductImage waiting = save("3850000000211", photo().status(ImageStatus.CANDIDATE));
        ProductImage longer = save("3850000000212",
                photo().status(ImageStatus.CANDIDATE).renderRetryAt(until.plusHours(1)));

        images.pauseSource(ImageSource.OPEN_ICECAT, until);

        // The bulk update goes past the persistence context, so the rows are read afresh.
        entities.clear();
        assertThat(images.findById(waiting.getId()).orElseThrow().getRenderRetryAt()).isEqualTo(until);
        assertThat(images.findById(longer.getId()).orElseThrow().getRenderRetryAt()).isEqualTo(until.plusHours(1));
    }

    private int follow(ProductImage image) {
        return images.followSourceUrl(image.getId(), NEW, ImageStatus.CANDIDATE, ImageStatus.HIDDEN,
                HiddenReason.JOB_SKIPPED);
    }

    private static ProductImage.ProductImageBuilder photo() {
        return ProductImage.builder().source(ImageSource.OPEN_ICECAT).externalKey("maker")
                .sourceUrl("https://images.icecat.biz/old.jpg").createdAt(LocalDateTime.of(2026, 12, 27, 12, 0));
    }

    private ProductImage save(String ean, ProductImage.ProductImageBuilder photo) {
        return images.saveAndFlush(photo.ean(ean).build());
    }
}
