package pingai.digitalcard;

import pingai.digitalcard.photo.DigitalCardPhotoService;
import pingai.shared.errors.NotFoundException;
import pingai.shared.photo.TestImages;
import pingai.support.FullStackTest;
import pingai.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import tools.jackson.databind.JsonNode;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Another user's card and its photos look exactly like an id nobody has used: 404 everywhere. */
class DigitalCardOwnershipTest extends FullStackTest {

    static final String CARD = """
            {"cardName":"Moja kartica","cardType":"loyalty","storeName":"Konzum","chainCode":"konzum",
             "codeValue":"3850123456789","codeType":"ean_13","cardColor":"#D50000"}
            """;

    @Autowired DigitalCardGuard guard;
    @Autowired DigitalCardRepository cardRepository;
    @Autowired DigitalCardPhotoService photoService;

    private User owner;
    private User stranger;
    private UUID cardId;

    @BeforeEach
    void setUp() throws Exception {
        owner = newUser("owner");
        stranger = newUser("stranger");
        cardId = UUID.randomUUID();
        mvc.perform(put("/api/digital-cards/{id}", cardId).with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content(CARD)).andExpect(status().isOk());
        mvc.perform(multipart(HttpMethod.PUT, "/api/digital-cards/{id}/photos/{slot}", cardId, "icon")
                .file(new MockMultipartFile("full", "icon.webp", "image/webp", TestImages.webp(32, 32)))
                .with(as(owner))).andExpect(status().isOk());
    }

    @Test
    void aNewCardWithATakenIdFailsInsteadOfOverwritingIt() {
        assertThatThrownBy(() -> cardRepository.saveAndFlush(DigitalCard.builder()
                .id(cardId).userId(stranger.getId()).cardName("Tuđa").cardType("loyalty").storeName("Konzum")
                .codeValue("1").codeType("qr_code").cardColor("#000000").build()))
                .isInstanceOf(DataAccessException.class);

        assertThat(cardRepository.findById(cardId)).hasValueSatisfying(card -> {
            assertThat(card.getUserId()).isEqualTo(owner.getId());
            assertThat(card.getCardName()).isEqualTo("Moja kartica");
        });
    }

    @Test
    void aStrangerGets404OnEveryCardRoute() throws Exception {
        mvc.perform(get("/api/digital-cards/{id}", cardId).with(as(stranger))).andExpect(status().isNotFound());
        mvc.perform(put("/api/digital-cards/{id}", cardId).with(as(stranger))
                .contentType(MediaType.APPLICATION_JSON).content(CARD)).andExpect(status().isNotFound());
        mvc.perform(put("/api/digital-cards/{id}/pin", cardId).with(as(stranger))
                .contentType(MediaType.APPLICATION_JSON).content("{\"pinned\":true}")).andExpect(status().isNotFound());
        mvc.perform(put("/api/digital-cards/{id}/archive", cardId).with(as(stranger))
                .contentType(MediaType.APPLICATION_JSON).content("{\"archived\":true}")).andExpect(status().isNotFound());
        mvc.perform(delete("/api/digital-cards/{id}", cardId).with(as(stranger))).andExpect(status().isNotFound());

        JsonNode card = body(mvc.perform(get("/api/digital-cards/{id}", cardId).with(as(owner))).andExpect(status().isOk()));
        assertThat(card.get("pinnedAt").isNull()).isTrue();
        assertThat(card.get("archivedAt").isNull()).isTrue();
        assertThat(card.get("photos")).hasSize(1);
    }

    @Test
    void aRepeatDeleteOfYourOwnCardAnswers204AndAStrangerStillGets404() throws Exception {
        mvc.perform(delete("/api/digital-cards/{id}", cardId).with(as(owner))).andExpect(status().isNoContent());
        mvc.perform(delete("/api/digital-cards/{id}", cardId).with(as(owner))).andExpect(status().isNoContent());

        mvc.perform(delete("/api/digital-cards/{id}", cardId).with(as(stranger))).andExpect(status().isNotFound());
        mvc.perform(delete("/api/digital-cards/{id}", UUID.randomUUID()).with(as(owner))).andExpect(status().isNotFound());
    }

    @Test
    void aStrangersUsedStampIsAcceptedButTouchesNothing() throws Exception {
        mvc.perform(post("/api/digital-cards/used").with(as(stranger)).contentType(MediaType.APPLICATION_JSON)
                        .content("[{\"id\":\"" + cardId + "\",\"usedAt\":\"2026-03-01T10:15:30Z\"}]"))
                .andExpect(status().isNoContent());

        JsonNode card = body(mvc.perform(get("/api/digital-cards/{id}", cardId).with(as(owner))).andExpect(status().isOk()));
        assertThat(card.get("lastUsedAt").isNull()).isTrue();

        mvc.perform(post("/api/digital-cards/used").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                        .content("[{\"id\":\"" + cardId + "\",\"usedAt\":\"2026-03-01T10:15:30Z\"}]"))
                .andExpect(status().isNoContent());
        card = body(mvc.perform(get("/api/digital-cards/{id}", cardId).with(as(owner))).andExpect(status().isOk()));
        assertThat(card.get("lastUsedAt").isNull()).isFalse();
    }

    @Test
    void aStrangerGets404OnEveryPhotoRoute() throws Exception {
        mvc.perform(get("/api/digital-cards/{id}/photos/{slot}", cardId, "icon").with(as(stranger)))
                .andExpect(status().isNotFound());
        mvc.perform(delete("/api/digital-cards/{id}/photos/{slot}", cardId, "icon").with(as(stranger)))
                .andExpect(status().isNotFound());
        mvc.perform(multipart(HttpMethod.PUT, "/api/digital-cards/{id}/photos/{slot}", cardId, "icon")
                        .file(new MockMultipartFile("full", "icon.webp", "image/webp", TestImages.webp(32, 32)))
                        .with(as(stranger)))
                .andExpect(status().isNotFound());

        mvc.perform(get("/api/digital-cards/{id}/photos/{slot}", cardId, "icon").with(as(owner))).andExpect(status().isOk());
    }

    @Test
    void theCardListReturnsOnlyTheCallersCards() throws Exception {
        JsonNode strangersCards = body(mvc.perform(get("/api/digital-cards/me").with(as(stranger))).andExpect(status().isOk()));
        assertThat(strangersCards).isEmpty();

        JsonNode ownersCards = body(mvc.perform(get("/api/digital-cards/me").with(as(owner))).andExpect(status().isOk()));
        assertThat(ownersCards).singleElement().satisfies(card -> assertThat(card.get("id").asString()).isEqualTo(cardId.toString()));
    }

    @Test
    void theGuardTreatsAStrangersCardLikeAnUnknownId() {
        assertThat(guard.ownsCard(owner.getId(), cardId)).isTrue();
        assertThatThrownBy(() -> guard.ownsCard(stranger.getId(), cardId))
                .isInstanceOf(NotFoundException.class).hasMessage("error.card.notFound");
        assertThatThrownBy(() -> guard.ownsCard(owner.getId(), UUID.randomUUID()))
                .isInstanceOf(NotFoundException.class).hasMessage("error.card.notFound");
    }

    @Test
    void theGuardLetsAPutCreateAnUnusedIdButNotTakeAStrangersCard() {
        assertThat(guard.mayWriteCard(owner.getId(), cardId)).isTrue();
        assertThat(guard.mayWriteCard(stranger.getId(), UUID.randomUUID())).isTrue();
        assertThatThrownBy(() -> guard.mayWriteCard(stranger.getId(), cardId))
                .isInstanceOf(NotFoundException.class).hasMessage("error.card.notFound");
    }

    // The service checks the slot before the card, so only a guard in front of it answers 404 here.
    @Test
    void theGuardRunsBeforeTheServiceBody() {
        assertThatThrownBy(() -> photoService.open(stranger.getId(), cardId, "no-such-slot", false, null))
                .isInstanceOf(NotFoundException.class).hasMessage("error.card.notFound");
    }
}
