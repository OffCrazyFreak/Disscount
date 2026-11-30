package disscount.productimage;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

import disscount.config.UploadLimitConfig;
import disscount.productimage.openfoodfacts.OpenFoodFactsClient;
import disscount.productimage.render.ProductImageRendering;
import disscount.shared.Timestamps;
import disscount.shared.photo.FakePhotoStore;
import disscount.shared.photo.PhotoDecodeLimiter;
import disscount.shared.photo.PhotoValidator;
import disscount.shared.photo.TestImages;
import disscount.user.ActiveUsers;
import disscount.user.AuthIdentityDao;
import disscount.user.User;
import disscount.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.jdbc.JdbcTestUtils;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;

@DataJpaTest(showSql = false)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
@Import({ActiveUsers.class, AuthIdentityDao.class, ProductImageWriteService.class, ProductImageUploadWriter.class, ProductImageViews.class,
        ProductImageRendering.class, ProductImageRemoval.class, UploadLimitConfig.class, PhotoValidator.class, PhotoDecodeLimiter.class,
        ProductImageConfirmationTest.StoreConfig.class})
class ProductImageConfirmationTest {

    static final String EAN = "8076800195057";

    @TestConfiguration
    static class StoreConfig {
        @Bean
        FakePhotoStore productOriginalStore() {
            return new FakePhotoStore();
        }

        @Bean
        FakePhotoStore productImageStore() {
            return new FakePhotoStore();
        }
    }

    @Autowired ProductImageWriteService writes;
    @Autowired ProductImageRepository images;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @MockitoBean OpenFoodFactsClient off;

    User ana;
    User marko;

    @BeforeEach
    void setUp() {
        JdbcTestUtils.deleteFromTables(jdbc, "app.product_image_report", "app.product_image",
                "app.product_image_set", "app.app_user");

        ana = users.save(User.builder().id(UUID.randomUUID()).username("ana").build());
        marko = users.save(User.builder().id(UUID.randomUUID()).username("marko").build());
    }

    @Test
    void anAccountOfTheMinimumAgeConfirmsAnotherUsersPhoto() {
        backdateAccount(marko, ProductImageUploadWriter.MIN_CONFIRMER_ACCOUNT_AGE);
        writes.upload(ana.getId(), EAN, jpeg());

        writes.upload(marko.getId(), EAN, jpeg());

        ProductImage anas = onlyPhotoOf(ana);
        assertThat(anas.getStatus()).isEqualTo(ImageStatus.VERIFIED);
        assertThat(anas.getConfirmedById()).isEqualTo(marko.getId());
    }

    @Test
    void anAccountYoungerThanTheMinimumAgeLeavesTheOtherPhotoUnconfirmed() {
        backdateAccount(marko, ProductImageUploadWriter.MIN_CONFIRMER_ACCOUNT_AGE.minusMinutes(1));
        writes.upload(ana.getId(), EAN, jpeg());

        writes.upload(marko.getId(), EAN, jpeg());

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
