package pingai.user;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import pingai.config.UploadLimitConfig;
import pingai.digitalcard.CardUserLock;
import pingai.digitalcard.DigitalCardMapper;
import pingai.digitalcard.DigitalCardRequest;
import pingai.digitalcard.DigitalCardService;
import pingai.digitalcard.photo.PhotoCleanupService;
import pingai.shared.BackgroundWork;
import pingai.shared.photo.FakePhotoStore;
import pingai.storename.StoreNameService;
import pingai.storename.StoreNameUpsert;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.jdbc.JdbcTestUtils;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/** With a pool of one, a request that needs a second connection while it holds the first can never finish. */
@DataJpaTest(showSql = false, properties = {
        "spring.datasource.url=jdbc:h2:mem:one-connection;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.hikari.maximum-pool-size=1",
        "spring.datasource.hikari.connection-timeout=1000",
        "background-work.threads=1"
})
// The app's own pooled data source on the test H2, as the slice's default embedded one has no pool to exhaust.
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
@Import({UserProvisioning.class, UserProfileCreator.class, ActiveUsers.class, AuthIdentityDao.class, DigitalCardService.class,
        DigitalCardMapper.class, CardUserLock.class, StoreNameService.class, StoreNameUpsert.class, PhotoCleanupService.class,
        UploadLimitConfig.class, BackgroundWork.class, OneConnectionPerRequestTest.StoreConfig.class})
class OneConnectionPerRequestTest {

    @TestConfiguration
    static class StoreConfig {
        @Bean
        FakePhotoStore photoStore() {
            return new FakePhotoStore();
        }
    }

    @Autowired UserProvisioning provisioning;
    @Autowired DigitalCardService cards;
    @Autowired PhotoCleanupService cleanup;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired FakePhotoStore store;
    @Autowired TransactionTemplate transactions;

    private final UUID userId = UUID.randomUUID();

    @BeforeEach
    void signIn() {
        JdbcTestUtils.deleteFromTables(jdbc, "app.wallet_card", "app.store_name_usage", "app.erasure_ledger", "app.app_user");
        provisioning.ensureActiveProfile(userId, "ana@example.com", "Ana", null);
    }

    @Test
    void aFirstLoginCreatesItsProfile() {
        assertThat(users.findById(userId)).isPresent();
    }

    @Test
    void aSavedCardStillCountsItsStoreName() {
        cards.upsert(userId, UUID.randomUUID(), cardOfAnUnlistedStore());

        assertThat(eventually("select count(*) from app.store_name_usage", 1)).isTrue();
    }

    @Test
    void aDeletedPhotoIsClearedFromTheQueue() {
        store.put("cards/old.jpg", new byte[] {1}, "image/jpeg");

        transactions.executeWithoutResult(status -> cleanup.enqueueKey("cards/old.jpg"));

        assertThat(eventually("select count(*) from app.photo_cleanup", 0)).isTrue();
        assertThat(store.objects).isEmpty();
    }

    private static DigitalCardRequest cardOfAnUnlistedStore() {
        return DigitalCardRequest.builder().cardName("Pekara").cardType("loyalty").storeName("Pekara Mlinar")
                .codeValue("3850123456789").codeType("ean_13").cardColor("#D50000").build();
    }

    private boolean eventually(String count, int wanted) {
        Instant deadline = Instant.now().plus(Duration.ofSeconds(5));

        while (Instant.now().isBefore(deadline)) {
            if (jdbc.queryForObject(count, Integer.class) == wanted) return true;
        }

        return false;
    }
}
