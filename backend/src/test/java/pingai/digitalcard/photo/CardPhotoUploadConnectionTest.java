package pingai.digitalcard.photo;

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
import pingai.digitalcard.CardUserLock;
import pingai.digitalcard.DigitalCardMapper;
import pingai.digitalcard.DigitalCardService;
import pingai.shared.BackgroundWork;
import pingai.shared.photo.CountingDecodeLimiter;
import pingai.shared.photo.FakePhotoStore;
import pingai.shared.photo.PhotoValidator;
import pingai.shared.photo.TestImages;
import pingai.storename.StoreNameService;
import pingai.storename.StoreNameUpsert;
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
import org.springframework.test.jdbc.JdbcTestUtils;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import static pingai.digitalcard.CardServiceTestSupport.request;
import static pingai.digitalcard.CardServiceTestSupport.user;
import static org.assertj.core.api.Assertions.assertThat;

/** Card photo uploads queued on the decode limiter hold no database connection, so a burst cannot starve the pool. */
@DataJpaTest(showSql = false, properties = {
        "spring.datasource.hikari.maximum-pool-size=2",
        "spring.datasource.hikari.connection-timeout=2000"
})
// The app's own pooled data source on the test H2, as the slice's default embedded one has no pool to exhaust.
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
@Import({ActiveUsers.class, AuthIdentityDao.class, DigitalCardService.class, DigitalCardPhotoService.class, DigitalCardMapper.class,
        StoreNameService.class, StoreNameUpsert.class, PhotoValidator.class, UploadLimitConfig.class,
        CardPhotoWriter.class, CardUserLock.class, PhotoCleanupService.class, BackgroundWork.class,
        CardPhotoUploadConnectionTest.Config.class})
class CardPhotoUploadConnectionTest {

    static final int UPLOADS = 4;

    @TestConfiguration
    static class Config {
        @Bean
        FakePhotoStore photoStore() {
            return new FakePhotoStore();
        }

        @Bean
        CountingDecodeLimiter photoDecodeLimiter() {
            return new CountingDecodeLimiter();
        }
    }

    @Autowired DigitalCardService cards;
    @Autowired DigitalCardPhotoService photos;
    @Autowired DigitalCardPhotoRepository photoRows;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;
    @Autowired CountingDecodeLimiter limiter;

    private final ExecutorService pool = Executors.newFixedThreadPool(UPLOADS + 1);

    @BeforeEach
    void setUp() {
        JdbcTestUtils.deleteFromTables(jdbc, "app.wallet_card_photo", "app.wallet_card", "app.app_user");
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

        List<Future<CardPhotoDto>> uploads = new ArrayList<>();
        for (int i = 0; i < UPLOADS; i++) {
            User owner = users.save(user());
            UUID cardId = UUID.randomUUID();
            cards.upsert(owner.getId(), cardId, request("Kartica"));
            uploads.add(pool.submit(() -> photos.upload(owner.getId(), cardId, "icon", icon(), null)));
        }
        limiter.awaitArrivals(1 + UPLOADS);

        assertThat(activeConnections()).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM app.wallet_card", Integer.class)).isEqualTo(UPLOADS);

        release.countDown();
        holder.get(10, TimeUnit.SECONDS);
        for (Future<CardPhotoDto> upload : uploads) upload.get(30, TimeUnit.SECONDS);
        assertThat(photoRows.count()).isEqualTo(UPLOADS);
    }

    private int activeConnections() throws SQLException {
        return dataSource.unwrap(HikariDataSource.class).getHikariPoolMXBean().getActiveConnections();
    }

    private static MockMultipartFile icon() {
        return new MockMultipartFile("full", "p.webp", "image/webp", TestImages.webp(32, 32));
    }
}
