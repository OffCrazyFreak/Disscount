package pingai.productimage;

import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import javax.sql.DataSource;

import com.zaxxer.hikari.HikariDataSource;
import pingai.config.UploadLimitConfig;
import pingai.shared.BackgroundWork;
import pingai.productimage.render.ProductImageCleanupService;
import pingai.productimage.ProductImageDtos.ProductImagesDto;
import pingai.productimage.openfoodfacts.OpenFoodFactsClient;
import pingai.productimage.render.ProductImageRendering;
import pingai.shared.photo.CountingDecodeLimiter;
import pingai.shared.photo.FakePhotoStore;
import pingai.shared.photo.PhotoValidator;
import pingai.shared.photo.TestImages;
import pingai.user.ActiveUsers;
import pingai.user.AuthIdentityDao;
import pingai.user.User;
import pingai.user.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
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

/** Uploads queued on the decode limiter hold no database connection, so a burst of them cannot starve the pool. */
@DataJpaTest(showSql = false, properties = {
        "spring.datasource.hikari.maximum-pool-size=2",
        "spring.datasource.hikari.connection-timeout=2000"
})
// The app's own pooled data source on the test H2, as the slice's default embedded one has no pool to exhaust.
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
@Import({ActiveUsers.class, AuthIdentityDao.class, ProductImageWriteService.class, ProductImageUploadWriter.class,
        ProductImageViews.class, ProductImageRendering.class, ProductImageCleanupService.class, BackgroundWork.class, ProductImageRemoval.class, UploadLimitConfig.class,
        PhotoValidator.class, ProductImageUploadConnectionTest.Config.class})
class ProductImageUploadConnectionTest {

    // One product each, so the writes do not queue on one product row while the pool is this small.
    static final List<String> EANS = List.of("8076800195057", "3856021300547", "3850102101017", "3850102101024");
    static final int UPLOADS = 4;

    @TestConfiguration
    static class Config {
        @Bean
        FakePhotoStore productOriginalStore() {
            return new FakePhotoStore();
        }

        @Bean
        FakePhotoStore productImageStore() {
            return new FakePhotoStore();
        }

        @Bean
        CountingDecodeLimiter photoDecodeLimiter() {
            return new CountingDecodeLimiter();
        }
    }

    @Autowired ProductImageWriteService writes;
    @Autowired ProductImageRepository images;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;
    @Autowired CountingDecodeLimiter limiter;
    @MockitoBean OpenFoodFactsClient off;

    private final ExecutorService pool = Executors.newFixedThreadPool(UPLOADS + 1);

    @BeforeEach
    void setUp() {
        JdbcTestUtils.deleteFromTables(jdbc, "app.product_image_report", "app.product_image",
                "app.product_image_set", "app.app_user");
        limiter.reset();
    }

    @AfterEach
    void tearDown() {
        pool.shutdownNow();
    }

    @Test
    void uploadsWaitingForADecodePermitLeaveThePoolFreeForOtherRequests() throws Exception {
        CountDownLatch release = new CountDownLatch(1);
        Future<?> holder = limiter.holdPermit(pool, release);

        List<Future<ProductImagesDto>> uploads = new ArrayList<>();
        for (int i = 0; i < UPLOADS; i++) {
            UUID uploader = users.save(User.builder().id(UUID.randomUUID()).username("user-" + i).build()).getId();
            String ean = EANS.get(i);
            uploads.add(pool.submit(() -> writes.upload(uploader, ean, jpeg())));
        }
        limiter.awaitArrivals(1 + UPLOADS);

        assertThat(activeConnections()).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM app.app_user", Integer.class)).isEqualTo(UPLOADS);

        release.countDown();
        holder.get(10, TimeUnit.SECONDS);
        for (Future<ProductImagesDto> upload : uploads) upload.get(30, TimeUnit.SECONDS);
        assertThat(images.count()).isEqualTo(UPLOADS);
    }

    @Test
    void anUploadHoldsNoConnectionWhenItReachesEitherDecode() {
        UUID uploader = users.save(User.builder().id(UUID.randomUUID()).username("solo").build()).getId();
        limiter.probeOnArrival(this::activeConnectionsOrFail);

        writes.upload(uploader, EANS.get(0), jpeg());

        // The validator's decode, then the render.
        assertThat(limiter.probedAtArrival()).containsExactly(0, 0);
    }

    private int activeConnectionsOrFail() {
        try {
            return activeConnections();
        } catch (SQLException e) {
            throw new IllegalStateException(e);
        }
    }

    private int activeConnections() throws SQLException {
        return dataSource.unwrap(HikariDataSource.class).getHikariPoolMXBean().getActiveConnections();
    }

    private static MockMultipartFile jpeg() {
        return new MockMultipartFile("photo", "p.jpg", "image/jpeg", TestImages.jpeg(400, 300));
    }
}
