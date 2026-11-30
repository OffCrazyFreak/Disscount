package disscount.digitalcard.photo;

import disscount.config.UploadLimitConfig;
import disscount.digitalcard.CardUserLock;
import disscount.digitalcard.DigitalCardMapper;
import disscount.digitalcard.DigitalCardRepository;
import disscount.digitalcard.DigitalCardService;
import disscount.shared.errors.BadRequestException;
import disscount.shared.photo.FakePhotoStore;
import disscount.shared.FixedWindowLimiter;
import disscount.shared.errors.NotFoundException;
import disscount.shared.photo.PhotoDecodeLimiter;
import disscount.shared.photo.PhotoStore;
import disscount.shared.photo.PhotoValidator;
import disscount.shared.errors.ServiceUnavailableException;
import disscount.shared.photo.TestImages;
import disscount.shared.errors.TooManyRequestsException;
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
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.jdbc.JdbcTestUtils;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.util.UUID;

import static disscount.digitalcard.CardServiceTestSupport.request;
import static disscount.digitalcard.CardServiceTestSupport.user;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@DataJpaTest(showSql = false)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
@Import({ActiveUsers.class, AuthIdentityDao.class, DigitalCardService.class, DigitalCardPhotoService.class, DigitalCardMapper.class,
        StoreNameService.class, StoreNameUpsert.class, PhotoValidator.class, UploadLimitConfig.class,
        CardPhotoWriter.class, CardUserLock.class, PhotoCleanupService.class,
        DigitalCardPhotoServiceTest.StoreConfig.class})
class DigitalCardPhotoServiceTest {

    @TestConfiguration
    static class StoreConfig {
        @Bean
        FakePhotoStore photoStore() {
            return new FakePhotoStore();
        }

        // A permit for every decode of the five concurrent uploads, so a slow machine can never turn one into a 503.
        @Bean
        PhotoDecodeLimiter photoDecodeLimiter() {
            return new PhotoDecodeLimiter(10, Duration.ofSeconds(30));
        }
    }

    @Autowired DigitalCardService cardService;
    @Autowired DigitalCardPhotoService photoService;
    @Autowired DigitalCardRepository cards;
    @Autowired DigitalCardPhotoRepository photos;
    @Autowired UserRepository users;
    @Autowired StoreNameSuggestionRepository storeNames;
    @Autowired StoreNameUsageRepository storeNameUsages;
    @Autowired PhotoStore store;
    @Autowired PhotoCleanupRepository cleanupRows;
    @Autowired @Qualifier(UploadLimitConfig.CARD_PHOTOS) FixedWindowLimiter limiter;
    @Autowired JdbcTemplate jdbc;
    @MockitoSpyBean CardPhotoWriter writer;

    User owner;
    UUID cardId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        cleanupRows.deleteAll();
        storeNameUsages.deleteAll();
        storeNames.deleteAll();
        // Row by row would skip soft-deleted rows, which @SQLRestriction hides from JPA.
        JdbcTestUtils.deleteFromTables(jdbc, "app.wallet_card_photo", "app.wallet_card", "app.app_user");
        limiter.sweep();
        fake().objects.clear();
        fake().enabled = true;
        fake().failDeletes = false;
        owner = users.save(user());
        cardService.upsert(owner.getId(), cardId, request("Kartica"));
    }

    @Test
    void uploadStoresFullAndThumbUnderContentAddressedKeys() {
        CardPhotoDto dto = photoService.upload(owner.getId(), cardId, "front",
                part(TestImages.webp(64, 48)), part(TestImages.webp(16, 12)));

        String prefix = "cards/" + owner.getId() + "/" + cardId + "/front-" + dto.sha256();
        assertThat(dto.slot()).isEqualTo("front");
        assertThat(dto.sha256()).hasSize(64);
        assertThat(fake().objects.keySet()).hasSize(2)
                .anyMatch(k -> k.matches(java.util.regex.Pattern.quote(prefix) + "-[0-9a-f]{12}\\.jpg"))
                .anyMatch(k -> k.matches(java.util.regex.Pattern.quote(prefix) + "-[0-9a-f]{12}-thumb\\.jpg"));
    }

    @Test
    void replacingASlotDeletesTheOldObjectsAfterCommit() {
        CardPhotoDto first = photoService.upload(owner.getId(), cardId, "back",
                part(TestImages.webp(64, 48)), part(TestImages.webp(16, 12)));
        CardPhotoDto second = photoService.upload(owner.getId(), cardId, "back",
                part(TestImages.webp(80, 60)), part(TestImages.webp(20, 15)));

        assertThat(second.sha256()).isNotEqualTo(first.sha256());
        assertThat(photos.findByCardId(cardId)).hasSize(1);
        assertThat(fake().objects.keySet()).hasSize(2).allMatch(k -> k.contains(second.sha256()));
    }

    @Test
    void deleteRemovesRowAndObjects() {
        photoService.upload(owner.getId(), cardId, "front", part(TestImages.webp(64, 48)), part(TestImages.webp(16, 12)));

        photoService.delete(owner.getId(), cardId, "front");

        assertThat(photos.findByCardId(cardId)).isEmpty();
        assertThat(fake().objects).isEmpty();
        assertThatThrownBy(() -> photoService.delete(owner.getId(), cardId, "front"))
                .isInstanceOf(NotFoundException.class);
    }

    @Test
    void openRejectsAStaleVersionAndForeignUsers() {
        CardPhotoDto dto = photoService.upload(owner.getId(), cardId, "icon", part(TestImages.webp(32, 32)), null);

        assertThat(photoService.open(owner.getId(), cardId, "icon", false, dto.sha256()).sha256())
                .isEqualTo(dto.sha256());
        assertThatThrownBy(() -> photoService.open(owner.getId(), cardId, "icon", false, "0".repeat(64)))
                .isInstanceOf(NotFoundException.class);
        assertThatThrownBy(() -> photoService.open(owner.getId(), cardId, "icon", true, null))
                .isInstanceOf(NotFoundException.class);
        assertThatThrownBy(() -> photoService.open(UUID.randomUUID(), cardId, "icon", false, null))
                .isInstanceOf(NotFoundException.class);
    }

    @Test
    void slotRulesAreEnforced() {
        MockMultipartFile img = part(TestImages.webp(64, 48));
        MockMultipartFile thumb = part(TestImages.webp(16, 12));

        assertThatThrownBy(() -> photoService.upload(owner.getId(), cardId, "side", img, thumb))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> photoService.upload(owner.getId(), cardId, "front", img, null))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> photoService.upload(owner.getId(), cardId, "icon", img, thumb))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> photoService.upload(owner.getId(), cardId, "front",
                part(TestImages.png(8, 8)), thumb)).isInstanceOf(BadRequestException.class);
        assertThat(fake().objects).isEmpty();
    }

    @Test
    void uploadOnAnotherUsersCardIsNotFound() {
        assertThatThrownBy(() -> photoService.upload(UUID.randomUUID(), cardId, "icon",
                part(TestImages.webp(32, 32)), null)).isInstanceOf(NotFoundException.class);
    }

    @Test
    void uploadAnswers503WhenStorageIsNotConfigured() {
        fake().enabled = false;

        assertThatThrownBy(() -> photoService.upload(owner.getId(), cardId, "icon",
                part(TestImages.webp(32, 32)), null)).isInstanceOf(ServiceUnavailableException.class);
    }

    @Test
    void readingAStoredPhotoAnswers503WhileStorageIsOff() {
        photoService.upload(owner.getId(), cardId, "icon", part(TestImages.webp(32, 32)), null);
        fake().enabled = false;

        assertThatThrownBy(() -> photoService.open(owner.getId(), cardId, "icon", false, null))
                .isInstanceOf(ServiceUnavailableException.class)
                .hasMessage("error.cardPhoto.unavailable");
    }

    @Test
    void twentyFirstUploadInAMinuteIsRateLimited() {
        for (int i = 0; i < 20; i++) {
            photoService.upload(owner.getId(), cardId, "icon", part(TestImages.webp(32 + i, 32)), null);
        }

        assertThatThrownBy(() -> photoService.upload(owner.getId(), cardId, "icon",
                part(TestImages.webp(99, 32)), null))
                .isInstanceOfSatisfying(TooManyRequestsException.class,
                        e -> assertThat(e.getRetryAfterSeconds()).isBetween(1L, 60L));
    }

    @Test
    void replacingOnlyTheThumbnailChangesTheVersionAndKeys() {
        byte[] full = TestImages.webp(64, 48);
        CardPhotoDto first = photoService.upload(owner.getId(), cardId, "front", part(full), part(TestImages.webp(16, 12)));
        CardPhotoDto second = photoService.upload(owner.getId(), cardId, "front", part(full), part(TestImages.webp(20, 15)));

        assertThat(second.sha256()).isNotEqualTo(first.sha256());
        assertThat(fake().objects.keySet()).hasSize(2).allMatch(k -> k.contains(second.sha256()));
        assertThat(photos.findByCardId(cardId)).singleElement()
                .satisfies(p -> assertThat(p.getSha256()).isEqualTo(second.sha256()));
    }

    @Test
    void concurrentUploadsToOneSlotLeaveOneRowAndOnlyItsObjects() throws Exception {
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(5);
        java.util.concurrent.CountDownLatch start = new java.util.concurrent.CountDownLatch(1);
        java.util.List<java.util.concurrent.Future<CardPhotoDto>> futures = new java.util.ArrayList<>();
        for (int i = 0; i < 5; i++) {
            int size = 20 + i;
            futures.add(pool.submit(() -> {
                start.await();
                return photoService.upload(owner.getId(), cardId, "back",
                        part(TestImages.webp(size * 4, size * 3)), part(TestImages.webp(size, size)));
            }));
        }
        start.countDown();
        for (java.util.concurrent.Future<CardPhotoDto> future : futures) future.get(30, java.util.concurrent.TimeUnit.SECONDS);
        pool.shutdown();

        assertThat(photos.findByCardId(cardId)).hasSize(1).first().satisfies(row ->
                assertThat(fake().objects.keySet()).containsExactlyInAnyOrder(row.getFullKey(), row.getThumbKey()));
    }

    @Test
    void aPhotoWriteAfterTheCardWasDeletedIsRefusedAndStoresNothing() {
        cardService.delete(owner.getId(), cardId);

        assertThatThrownBy(() -> writer.replace(owner.getId(), cardId, "icon",
                new CardPhotoWriter.Stored("a".repeat(64), "cards/k.webp", null, "image/webp", 10)))
                .isInstanceOf(NotFoundException.class);
        assertThat(photos.findByCardId(cardId)).isEmpty();
    }

    @Test
    void aFailedRowWriteRemovesTheObjectsJustStoredButKeepsLiveOnes() {
        byte[] bytes = TestImages.webp(32, 32);
        CardPhotoDto live = photoService.upload(owner.getId(), cardId, "icon", part(bytes), null);
        org.mockito.Mockito.doThrow(new IllegalStateException("db down")).when(writer)
                .replace(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());

        assertThatThrownBy(() -> photoService.upload(owner.getId(), cardId, "icon", part(bytes), null))
                .isInstanceOf(IllegalStateException.class);
        assertThat(fake().objects.keySet()).singleElement().satisfies(k -> assertThat(k).contains(live.sha256()));

        assertThatThrownBy(() -> photoService.upload(owner.getId(), cardId, "icon", part(TestImages.webp(40, 40)), null))
                .isInstanceOf(IllegalStateException.class);
        assertThat(fake().objects.keySet()).singleElement().satisfies(k -> assertThat(k).contains(live.sha256()));
    }

    private FakePhotoStore fake() {
        return (FakePhotoStore) store;
    }

    private static MockMultipartFile part(byte[] bytes) {
        return new MockMultipartFile("full", "p.webp", "image/webp", bytes);
    }
}
