package disscount.digitalcard;

import disscount.digitalcard.photo.DigitalCardPhotoRepository;
import disscount.digitalcard.photo.DigitalCardPhotoService;
import disscount.shared.errors.LimitReachedException;
import disscount.shared.errors.UserLimit;
import disscount.shared.photo.FakePhotoStore;
import disscount.shared.photo.TestImages;
import disscount.storename.StoreNameSuggestionRepository;
import disscount.support.Concurrently;
import disscount.support.FullStackTest;
import disscount.support.MigratedPostgres;
import disscount.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;

import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;

import static disscount.digitalcard.CardServiceTestSupport.request;
import static org.assertj.core.api.Assertions.assertThat;

/** PostgreSQL, because these races are decided by its row locks, which H2 only imitates. */
@MigratedPostgres
class DigitalCardRacePostgresTest extends FullStackTest {

    private static final int LIMIT = UserLimit.DIGITAL_CARDS.max();

    // At most the four decode permits, so a slow machine cannot turn an upload into a 503.
    private static final int PHOTO_UPLOADS = 4;

    @Autowired DigitalCardService cards;
    @Autowired DigitalCardPhotoService cardPhotos;
    @Autowired DigitalCardRepository cardRows;
    @Autowired DigitalCardPhotoRepository photoRows;
    @Autowired StoreNameSuggestionRepository storeNames;

    User owner;

    @BeforeEach
    void setUp() {
        owner = newUser("owner");
    }

    @Test
    void concurrentPutsOfOneIdAllSucceedAsUpdates() throws Exception {
        UUID id = UUID.randomUUID();
        String store = "Dućan " + UUID.randomUUID().toString().substring(0, 8);
        DigitalCardRequest custom = request("Zajednička").toBuilder().chainCode(null).storeName(store).build();

        List<Throwable> failures = Concurrently.run(6, i -> cards.upsert(owner.getId(), id, custom));

        assertThat(failures).isEmpty();
        assertThat(cardRows.findActiveByUserId(owner.getId())).hasSize(1);
        assertThat(storeNames.findAll()).filteredOn(name -> name.getName().equals(store))
                .singleElement()
                .satisfies(name -> assertThat(name.getUseCount()).isEqualTo(1));
    }

    @Test
    void concurrentCreatesCannotPassTheCap() throws Exception {
        saveCards(LIMIT - 1);

        List<Throwable> failures = Concurrently.run(6,
                i -> cards.upsert(owner.getId(), UUID.randomUUID(), request("Nova " + i)));

        assertThat(failures).hasSize(5).allMatch(LimitReachedException.class::isInstance);
        assertThat(cardRows.countActiveByUserId(owner.getId())).isEqualTo(LIMIT);
    }

    @Test
    void concurrentUploadsToOneSlotLeaveOneRowAndOnlyItsObjects() throws Exception {
        UUID cardId = UUID.randomUUID();
        cards.upsert(owner.getId(), cardId, request("Kartica"));

        List<Throwable> failures = Concurrently.run(PHOTO_UPLOADS, i -> cardPhotos.upload(owner.getId(), cardId, "back",
                part(TestImages.webp((20 + i) * 4, (20 + i) * 3)), part(TestImages.webp(20 + i, 20 + i))));

        assertThat(failures).isEmpty();
        assertThat(photoRows.findByCardId(cardId)).singleElement().satisfies(row ->
                assertThat(((FakePhotoStore) photoStore).objects.keySet())
                        .containsExactlyInAnyOrder(row.getFullKey(), row.getThumbKey()));
    }

    private void saveCards(int count) {
        cardRows.saveAll(IntStream.range(0, count).mapToObj(i -> DigitalCard.builder()
                .id(UUID.randomUUID()).userId(owner.getId()).cardName("Kartica " + i).cardType("other")
                .storeName("Dućan").codeValue("1").codeType("unknown").cardColor("#616161").build()).toList());
    }

    private static MockMultipartFile part(byte[] bytes) {
        return new MockMultipartFile("full", "p.webp", "image/webp", bytes);
    }
}
