package disscount.digitalcard.photo;

import disscount.config.UploadLimitConfig;
import disscount.digitalcard.CardUserLock;
import disscount.digitalcard.DigitalCardMapper;
import disscount.digitalcard.DigitalCardRepository;
import disscount.digitalcard.DigitalCardService;
import disscount.shared.photo.FakePhotoStore;
import disscount.shared.FixedWindowLimiter;
import disscount.shared.photo.PhotoDecodeLimiter;
import disscount.shared.photo.PhotoValidator;
import disscount.shared.photo.TestImages;
import disscount.shared.Timestamps;
import disscount.storename.StoreNameService;
import disscount.storename.StoreNameSuggestionRepository;
import disscount.storename.StoreNameUpsert;
import disscount.storename.StoreNameUsageRepository;
import disscount.user.ActiveUsers;
import disscount.user.AuthIdentityDao;
import disscount.user.User;
import disscount.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.jdbc.JdbcTestUtils;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static disscount.digitalcard.CardServiceTestSupport.request;
import static disscount.digitalcard.CardServiceTestSupport.user;
import static org.assertj.core.api.Assertions.assertThat;

@DataJpaTest(showSql = false)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
@Import({ActiveUsers.class, AuthIdentityDao.class, DigitalCardService.class, DigitalCardPhotoService.class, DigitalCardMapper.class,
        StoreNameService.class, StoreNameUpsert.class, PhotoValidator.class, PhotoDecodeLimiter.class, UploadLimitConfig.class,
        CardPhotoWriter.class, CardUserLock.class, PhotoCleanupService.class,
        PhotoCleanupServiceTest.StoreConfig.class})
class PhotoCleanupServiceTest {

    @TestConfiguration
    static class StoreConfig {
        @Bean
        FakePhotoStore photoStore() {
            return new FakePhotoStore();
        }
    }

    @Autowired DigitalCardService cardService;
    @Autowired DigitalCardPhotoService photoService;
    @Autowired PhotoCleanupService cleanup;
    @Autowired PhotoCleanupRepository queue;
    @Autowired DigitalCardRepository cards;
    @Autowired DigitalCardPhotoRepository photos;
    @Autowired UserRepository users;
    @Autowired StoreNameSuggestionRepository storeNames;
    @Autowired StoreNameUsageRepository storeNameUsages;
    @Autowired FakePhotoStore store;
    @Autowired @Qualifier(UploadLimitConfig.CARD_PHOTOS) FixedWindowLimiter limiter;
    @Autowired JdbcTemplate jdbc;

    User owner;
    UUID cardId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        queue.deleteAll();
        storeNameUsages.deleteAll();
        storeNames.deleteAll();
        // Row by row would skip soft-deleted rows, which @SQLRestriction hides from JPA.
        JdbcTestUtils.deleteFromTables(jdbc, "app.wallet_card_photo", "app.wallet_card", "app.app_user");
        limiter.sweep();
        store.objects.clear();
        store.enabled = true;
        store.failDeletes = false;
        store.failingKeys.clear();
        owner = users.save(user());
        cardService.upsert(owner.getId(), cardId, request("Kartica"));
    }

    @Test
    void successfulDeletesLeaveNothingQueued() {
        upload("front");

        photoService.delete(owner.getId(), cardId, "front");

        assertThat(store.objects).isEmpty();
        assertThat(queue.findAll()).isEmpty();
    }

    @Test
    void aFailedDeleteStaysQueuedAndTheSweepRetriesIt() {
        upload("front");
        upload("icon");
        store.failDeletes = true;

        cardService.delete(owner.getId(), cardId);

        assertThat(photos.findByCardId(cardId)).isEmpty();
        assertThat(store.objects).hasSize(3);
        assertThat(queue.findAll()).singleElement().satisfies(row -> {
            assertThat(row.isPrefix()).isTrue();
            assertThat(row.getKeyOrPrefix()).isEqualTo("cards/" + owner.getId() + "/" + cardId + "/");
        });

        cleanup.retryPending();
        assertThat(queue.findAll()).hasSize(1);

        store.failDeletes = false;
        cleanup.retryPending();

        assertThat(store.objects).isEmpty();
        assertThat(queue.findAll()).isEmpty();
    }

    @Test
    void replacingAPhotoQueuesTheOldKeysUntilTheyAreGone() {
        upload("icon");
        store.failDeletes = true;
        MockMultipartFile next = new MockMultipartFile("full", "p.webp", "image/webp", TestImages.webp(48, 48));

        photoService.upload(owner.getId(), cardId, "icon", next, null);

        assertThat(queue.findAll()).singleElement().satisfies(row -> assertThat(row.isPrefix()).isFalse());
        assertThat(store.objects).hasSize(2);

        store.failDeletes = false;
        cleanup.retryPending();

        assertThat(store.objects).hasSize(1);
        assertThat(queue.findAll()).isEmpty();
    }

    @Test
    void reuploadingAReplacedPhotoKeepsItsObjectsThroughTheRetry() {
        MockMultipartFile a = new MockMultipartFile("full", "p.webp", "image/webp", TestImages.webp(32, 32));
        MockMultipartFile b = new MockMultipartFile("full", "p.webp", "image/webp", TestImages.webp(48, 48));
        photoService.upload(owner.getId(), cardId, "icon", a, null);
        String keyA = photos.findByCardId(cardId).get(0).getFullKey();

        store.failDeletes = true;
        photoService.upload(owner.getId(), cardId, "icon", b, null);
        assertThat(queue.findAll()).extracting(PhotoCleanup::getKeyOrPrefix).containsExactly(keyA);

        photoService.upload(owner.getId(), cardId, "icon", a, null);
        String liveKey = photos.findByCardId(cardId).get(0).getFullKey();
        store.failDeletes = false;
        cleanup.retryPending();

        assertThat(liveKey).isNotEqualTo(keyA);
        assertThat(store.objects).containsKey(liveKey).doesNotContainKey(keyA);
        assertThat(queue.findAll()).isEmpty();
    }

    @Test
    void aQueuedKeyThatALiveRowStillUsesIsDroppedNotDeleted() {
        upload("icon");
        String key = photos.findByCardId(cardId).get(0).getFullKey();
        queue.save(PhotoCleanup.builder().keyOrPrefix(key).prefix(false).build());

        cleanup.retryPending();

        assertThat(store.objects).containsKey(key);
        assertThat(queue.findAll()).isEmpty();
    }

    @Test
    void accountDeletionQueuesTheUserPrefixAndSurvivesAStorageOutage() {
        upload("icon");
        store.failDeletes = true;

        cardService.deleteAllForUser(owner.getId());

        assertThat(cards.findAll()).isEmpty();
        assertThat(queue.findAll()).extracting(PhotoCleanup::getKeyOrPrefix)
                .containsExactly("cards/" + owner.getId() + "/");

        store.failDeletes = false;
        cleanup.retryPending();

        assertThat(store.objects).isEmpty();
        assertThat(queue.findAll()).isEmpty();
    }

    @Test
    void rowsStayQueuedWhileStorageIsNotConfigured() {
        upload("icon");
        store.enabled = false;

        cardService.delete(owner.getId(), cardId);
        cleanup.retryPending();

        assertThat(queue.findAll()).hasSize(1);
        assertThat(store.objects).hasSize(1);

        store.enabled = true;
        cleanup.retryPending();

        assertThat(queue.findAll()).isEmpty();
        assertThat(store.objects).isEmpty();
    }

    @Test
    void cardDeletesQueueNothingForPhotosThatWereNeverStored() {
        store.enabled = false;

        cardService.delete(owner.getId(), cardId);
        cardService.purgeDeletedBefore(Timestamps.nowUtc().plusDays(1));

        assertThat(queue.findAll()).isEmpty();
    }

    @Test
    void accountDeletionQueuesTheUserPrefixEvenWithStorageOff() {
        store.enabled = false;

        cardService.deleteAllForUser(owner.getId());

        assertThat(queue.findAll()).extracting(PhotoCleanup::getKeyOrPrefix)
                .containsExactly("cards/" + owner.getId() + "/");
    }

    @Test
    void removingAPhotoStoredBeforeStorageWasSwitchedOffQueuesBothKeys() {
        upload("front");
        String fullKey = photos.findByCardId(cardId).get(0).getFullKey();
        String thumbKey = photos.findByCardId(cardId).get(0).getThumbKey();
        store.enabled = false;

        photoService.delete(owner.getId(), cardId, "front");

        assertThat(queue.findAll()).extracting(PhotoCleanup::getKeyOrPrefix)
                .containsExactlyInAnyOrder(fullKey, thumbKey);
    }

    private void upload(String slot) {
        MockMultipartFile full = new MockMultipartFile("full", "p.webp", "image/webp", TestImages.webp(32, 32));
        MockMultipartFile thumb = new MockMultipartFile("thumb", "t.webp", "image/webp", TestImages.webp(16, 16));
        photoService.upload(owner.getId(), cardId, slot, full, "icon".equals(slot) ? null : thumb);
    }

    @Test
    void rowsThatKeepFailingDoNotHideTheRowsBehindThemFromTheSweep() {
        store.enabled = false;
        for (int i = 0; i < 250; i++) {
            String key = PhotoKeys.cardPrefix(owner.getId(), cardId) + "stuck-" + i + ".webp";
            store.objects.put(key, new byte[]{1});
            store.failingKeys.add(key);
            cleanup.enqueueKey(key);
        }
        String behind = PhotoKeys.cardPrefix(owner.getId(), cardId) + "behind.webp";
        store.objects.put(behind, new byte[]{1});
        cleanup.enqueueKey(behind);
        jdbc.update("UPDATE app.photo_cleanup SET created_at = created_at + INTERVAL '1' HOUR WHERE key_or_prefix = ?", behind);
        store.enabled = true;

        cleanup.retryPending();

        assertThat(store.objects).doesNotContainKey(behind);
        assertThat(queue.findAll()).hasSize(250);
    }
}
