package disscount.productimage;

import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.IntStream;

import disscount.shared.Timestamps;
import disscount.shared.errors.LimitReachedException;
import disscount.shared.errors.UserLimit;
import disscount.shared.photo.TestImages;
import disscount.support.Concurrently;
import disscount.support.FullStackTest;
import disscount.support.MigratedPostgres;
import disscount.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** PostgreSQL, because the parallel uploads are decided by its row locks, which H2 only imitates. */
@MigratedPostgres
class ProductPhotoLimitTest extends FullStackTest {

    @Autowired ProductImageWriteService writes;
    @Autowired ProductImageRepository images;
    @Autowired JdbcTemplate jdbc;

    // Fresh users and products per test, as other classes leave their rows in the shared database.
    User ana;
    User admin;
    String ean;
    String otherEan;

    @BeforeEach
    void setUp() {
        ana = newUser("ana");
        admin = newAdmin();
        ean = randomEan();
        otherEan = randomEan();
    }

    @Test
    void theThirdPhotoOfAProductPassesAndTheFourthIsRefused() {
        savePhotos(ana, 2, ean);
        writes.upload(ana.getId(), ean, jpeg());

        assertRefused(() -> writes.upload(ana.getId(), ean, jpeg()), UserLimit.PRODUCT_PHOTOS_PER_PRODUCT);
        writes.upload(ana.getId(), otherEan, jpeg());
        assertThat(images.countByContributorIdAndEan(ana.getId(), ean)).isEqualTo(3);
    }

    @Test
    void aCodePaddedWithZerosIsTheSameProduct() {
        savePhotos(ana, 2, "12345678905");
        writes.upload(ana.getId(), "0012345678905", jpeg());

        assertThat(images.countByContributorIdAndEan(ana.getId(), "12345678905")).isEqualTo(3);
        assertRefused(() -> writes.upload(ana.getId(), "00012345678905", jpeg()), UserLimit.PRODUCT_PHOTOS_PER_PRODUCT);
    }

    @Test
    void theSeventyFifthPhotoOfTheDayPassesAndTheNextWaitsForTheNextUtcDay() {
        savePhotosOfDifferentProducts(ana, 74);
        writes.upload(ana.getId(), ean, jpeg());

        assertRefused(() -> writes.upload(ana.getId(), otherEan, jpeg()), UserLimit.PRODUCT_PHOTOS_PER_DAY);

        backdateToYesterday(ana);
        writes.upload(ana.getId(), otherEan, jpeg());
    }

    @Test
    void theThreeHundredthPhotoPassesAndTheNextIsRefusedOnAnyDay() {
        savePhotosOfDifferentProducts(ana, 299);
        backdateToYesterday(ana);
        writes.upload(ana.getId(), ean, jpeg());

        assertRefused(() -> writes.upload(ana.getId(), otherEan, jpeg()), UserLimit.PRODUCT_PHOTOS);
    }

    @Test
    void photosAnAdminRemovedStillCount() {
        savePhotos(ana, 3, ean);
        jdbc.update("UPDATE app.product_image SET deleted_at = ? WHERE contributor_id = ?",
                Timestamps.nowUtc(), ana.getId());

        assertRefused(() -> writes.upload(ana.getId(), ean, jpeg()), UserLimit.PRODUCT_PHOTOS_PER_PRODUCT);
    }

    @Test
    void anAdminHasNoLimit() {
        savePhotosOfDifferentProducts(admin, 300);
        savePhotos(admin, 3, ean);

        writes.upload(admin.getId(), ean, jpeg());

        assertThat(images.countByContributorId(admin.getId())).isEqualTo(304);
    }

    @Test
    void parallelUploadsCannotPassTheDailyLimit() throws Exception {
        savePhotosOfDifferentProducts(ana, 74);
        List<String> eans = IntStream.range(0, 6).mapToObj(i -> "385000000010" + i).toList();

        List<Throwable> failures = Concurrently.run(6, i -> writes.upload(ana.getId(), eans.get(i), jpeg()));

        assertThat(failures).hasSize(5).allSatisfy(failure -> assertThat(failure)
                .isInstanceOfSatisfying(LimitReachedException.class,
                        e -> assertThat(e.getLimit()).isEqualTo(UserLimit.PRODUCT_PHOTOS_PER_DAY)));
        assertThat(images.countByContributorId(ana.getId())).isEqualTo(75);
    }

    private void savePhotos(User contributor, int count, String ean) {
        images.saveAll(IntStream.range(0, count).mapToObj(i -> photo(contributor, ean)).toList());
    }

    private void savePhotosOfDifferentProducts(User contributor, int count) {
        images.saveAll(IntStream.range(0, count).mapToObj(i -> photo(contributor, "38590000%05d".formatted(i))).toList());
    }

    private static ProductImage photo(User contributor, String ean) {
        return ProductImage.builder()
                .ean(ean)
                .source(ImageSource.USER)
                .status(ImageStatus.PENDING)
                .contributorId(contributor.getId())
                .build();
    }

    private void backdateToYesterday(User contributor) {
        LocalDateTime yesterday = Timestamps.nowUtc().minusDays(1);
        jdbc.update("UPDATE app.product_image SET created_at = ? WHERE contributor_id = ?", yesterday, contributor.getId());
    }

    private static String randomEan() {
        return "38" + ThreadLocalRandom.current().nextLong(10_000_000_000L, 100_000_000_000L);
    }

    private static void assertRefused(Runnable upload, UserLimit limit) {
        assertThatThrownBy(upload::run)
                .isInstanceOfSatisfying(LimitReachedException.class, e -> assertThat(e.getLimit()).isEqualTo(limit));
    }

    private static MockMultipartFile jpeg() {
        return new MockMultipartFile("photo", "p.jpg", "image/jpeg", TestImages.jpeg(400, 300));
    }
}
