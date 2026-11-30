package disscount.productimage;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

import disscount.shared.Timestamps;
import disscount.shared.photo.TestImages;
import disscount.support.FullStackTest;
import disscount.support.MigratedPostgres;
import disscount.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;

import static org.assertj.core.api.Assertions.assertThat;

/** PostgreSQL with ProductPhotoLimitTest, which these came from; a fresh product per test keeps other rows out. */
@MigratedPostgres
class ProductImageConfirmationTest extends FullStackTest {

    @Autowired ProductImageWriteService writes;
    @Autowired ProductImageRepository images;
    @Autowired JdbcTemplate jdbc;

    User ana;
    User marko;
    String ean;

    @BeforeEach
    void setUp() {
        ana = newUser("ana");
        marko = newUser("marko");
        ean = "38" + ThreadLocalRandom.current().nextLong(10_000_000_000L, 100_000_000_000L);
    }

    @Test
    void anAccountOfTheMinimumAgeConfirmsAnotherUsersPhoto() {
        backdateAccount(marko, ProductImageUploadWriter.MIN_CONFIRMER_ACCOUNT_AGE);
        writes.upload(ana.getId(), ean, jpeg());

        writes.upload(marko.getId(), ean, jpeg());

        ProductImage anas = onlyPhotoOf(ana);
        assertThat(anas.getStatus()).isEqualTo(ImageStatus.VERIFIED);
        assertThat(anas.getConfirmedById()).isEqualTo(marko.getId());
    }

    @Test
    void anAccountYoungerThanTheMinimumAgeLeavesTheOtherPhotoUnconfirmed() {
        backdateAccount(marko, ProductImageUploadWriter.MIN_CONFIRMER_ACCOUNT_AGE.minusMinutes(1));
        writes.upload(ana.getId(), ean, jpeg());

        writes.upload(marko.getId(), ean, jpeg());

        ProductImage anas = onlyPhotoOf(ana);
        assertThat(anas.getStatus()).isEqualTo(ImageStatus.PENDING);
        assertThat(anas.getConfirmedById()).isNull();
        assertThat(onlyPhotoOf(marko).getStatus()).isEqualTo(ImageStatus.PENDING);
    }

    private ProductImage onlyPhotoOf(User contributor) {
        List<ProductImage> photos = images.findByContributorId(contributor.getId());
        assertThat(photos).hasSize(1);
        return photos.get(0);
    }

    private void backdateAccount(User user, Duration age) {
        jdbc.update("UPDATE app.app_user SET created_at = ? WHERE id = ?", Timestamps.nowUtc().minus(age), user.getId());
    }

    private static MockMultipartFile jpeg() {
        return new MockMultipartFile("photo", "p.jpg", "image/jpeg", TestImages.jpeg(400, 300));
    }
}
