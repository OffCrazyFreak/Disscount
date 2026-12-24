package pingai.notification;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

import pingai.notification.SeenRequest.ShownNews;
import pingai.support.ApiContract;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import pingai.user.User;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@MigratedPostgres
class CardExpiryNoticesTest extends FullStackTest {

    @Autowired JdbcTemplate jdbc;
    @Autowired CardExpiryJob job;
    @Autowired NotificationRepository notifications;
    @Autowired TransactionTemplate transaction;

    private final LocalDate today = LocalDate.now(CardExpiryNotices.ZAGREB);
    private final UUID card = UUID.randomUUID();
    private User ana;

    @BeforeEach
    void setUp() {
        ana = newUser("ana");
    }

    @Test
    void theJobAnnouncesACardOnceWhenItsLastWeekBegins() throws Exception {
        save(card, "Poklon dm", today.plusDays(8));
        job.announceEndingCards();
        assertThat(cardsInBell()).isEmpty();

        aDayPasses();
        job.announceEndingCards();

        JsonNode bell = bell();
        ApiContract.assertMatches("BellDto", bell);
        JsonNode shown = bell.at("/expiringCards/0");
        assertThat(shown.at("/cardId").stringValue()).isEqualTo(card.toString());
        assertThat(shown.at("/cardName").stringValue()).isEqualTo("Poklon dm");
        assertThat(shown.at("/expiresOn").stringValue()).isEqualTo(today.plusDays(7).toString());
        assertThat(shown.at("/isNew").booleanValue()).isTrue();

        seen(shown);
        job.announceEndingCards();
        assertThat(isNew()).isFalse();
        assertThat(rows()).hasSize(1);
    }

    @Test
    void aCardSavedInItsLastWeekIsShownWithoutBeingNews() throws Exception {
        save(card, "Poklon dm", today);
        job.announceEndingCards();

        assertThat(cardsInBell()).hasSize(1);
        assertThat(isNew()).isFalse();
    }

    @Test
    void aCardWithoutADateOrPastItIsNotShown() throws Exception {
        save(card, "Bez datuma", null);
        save(UUID.randomUUID(), "Istekla", today.minusDays(1));
        job.announceEndingCards();

        assertThat(cardsInBell()).isEmpty();
        assertThat(rows()).isEmpty();
    }

    @Test
    void aCardLeavesTheBellTheDayAfterItsLast() throws Exception {
        save(card, "Poklon dm", today);
        jdbc.update("update app.notification set data = jsonb_set(data, '{expiresOn}', to_jsonb(?::text)) where user_id = ?",
                today.minusDays(1).toString(), ana.getId());
        assertThat(cardsInBell()).as("before the job has run").isEmpty();

        jdbc.update("update app.wallet_card set expires_on = ? where id = ?", today.minusDays(1), card);
        job.announceEndingCards();
        assertThat(rows()).singleElement().satisfies(row -> assertThat(row.get("ended_at")).isNotNull());
    }

    @Test
    void aNewNameShowsAtOnceAndStaysSeenAndANewDateIsANewMessage() throws Exception {
        announce();
        seen(bell().at("/expiringCards/0"));

        save(card, "Poklon za mamu", today.plusDays(7));
        assertThat(bell().at("/expiringCards/0/cardName").stringValue()).isEqualTo("Poklon za mamu");
        assertThat(isNew()).isFalse();

        save(card, "Poklon za mamu", today.plusDays(3));
        assertThat(cardsInBell()).hasSize(1);
        assertThat(rows()).hasSize(2);

        save(card, "Poklon za mamu", today.plusDays(8));
        assertThat(cardsInBell()).isEmpty();
        // Not today plus 7, which was announced above.
        jdbc.update("update app.wallet_card set expires_on = ? where id = ?", today.plusDays(6), card);
        job.announceEndingCards();
        assertThat(isNew()).isTrue();
    }

    @Test
    void changingOneCardStillAnnouncesAnotherThatIsDue() throws Exception {
        save(card, "Poklon dm", today.plusDays(8));
        aDayPasses();

        save(UUID.randomUUID(), "Druga", null);

        assertThat(cardsInBell()).hasSize(1);
        assertThat(isNew()).isTrue();
    }

    @Test
    void anArchivedCardComesBackWithItsMarksAndIsNotNewsAgain() throws Exception {
        announce();
        LocalDateTime news = newsAt();

        archive(true);
        assertThat(cardsInBell()).isEmpty();

        archive(false);
        job.announceEndingCards();
        assertThat(cardsInBell()).hasSize(1);
        assertThat(newsAt()).isEqualTo(news);
        assertThat(isNew()).as("the person has just taken it out of the archive").isFalse();
        assertThat(rows()).hasSize(1);
    }

    @Test
    void aRenameKeepsAMarkAnotherDeviceMadeMeanwhile() throws Exception {
        announce();
        JsonNode shown = bell().at("/expiringCards/0");

        transaction.executeWithoutResult(status -> {
            Notification loaded = notifications.findByUserIdAndKind(ana.getId(), NotificationKind.CARD_EXPIRY).getFirst();
            CompletableFuture.runAsync(() -> markSeenElsewhere(shown)).join();
            Map<String, Object> renamed = new HashMap<>(loaded.getData());
            renamed.put("cardName", "Za mamu");
            loaded.keepOpen(renamed, LocalDateTime.now());
        });

        assertThat(bell().at("/expiringCards/0/cardName").stringValue()).isEqualTo("Za mamu");
        assertThat(isNew()).isFalse();
    }

    @Test
    void theJobDeletesARowNinetyDaysAfterItEnded() throws Exception {
        announce();
        archive(true);
        jdbc.update("update app.notification set ended_at = ended_at - interval '89 days'");
        job.announceEndingCards();
        assertThat(rows()).hasSize(1);

        jdbc.update("update app.notification set ended_at = ended_at - interval '2 days'");
        job.announceEndingCards();
        assertThat(rows()).isEmpty();
    }

    @Test
    void deletingACardRemovesItsRowAndNobodyElses() throws Exception {
        announce();
        User ivo = newUser("ivo");
        save(ivo, UUID.randomUUID(), "Ivina", today);

        mvc.perform(delete("/api/digital-cards/{id}", card).with(as(ana))).andExpect(status().isNoContent());

        assertThat(rows()).isEmpty();
        assertThat(jdbc.queryForObject("select count(*) from app.notification where user_id = ?", Integer.class, ivo.getId()))
                .isEqualTo(1);
    }

    private void announce() throws Exception {
        save(card, "Poklon dm", today.plusDays(8));
        aDayPasses();
        job.announceEndingCards();
        assertThat(isNew()).isTrue();
    }

    /** The clock cannot move, so the date comes one day closer instead. */
    private void aDayPasses() {
        jdbc.update("update app.wallet_card set expires_on = expires_on - 1 where user_id = ?", ana.getId());
    }

    private void save(UUID id, String name, LocalDate expiresOn) throws Exception {
        save(ana, id, name, expiresOn);
    }

    private void save(User user, UUID id, String name, LocalDate expiresOn) throws Exception {
        String date = expiresOn == null ? "null" : "\"" + expiresOn + "\"";
        mvc.perform(put("/api/digital-cards/{id}", id).with(as(user)).contentType(MediaType.APPLICATION_JSON).content("""
                {"cardName": "%s", "cardType": "gift", "storeName": "dm", "chainCode": "dm", "codeValue": "123",
                 "codeType": "unknown", "cardColor": "#3F51B5", "expiresOn": %s}
                """.formatted(name, date))).andExpect(status().isOk());
    }

    private void archive(boolean archived) throws Exception {
        mvc.perform(put("/api/digital-cards/{id}/archive", card).with(as(ana)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"archived\": " + archived + "}")).andExpect(status().isOk());
    }

    private void seen(JsonNode shown) throws Exception {
        ShownNews news = new ShownNews(
                UUID.fromString(shown.at("/id").stringValue()), LocalDateTime.parse(shown.at("/newsAt").stringValue()));
        mvc.perform(put("/api/notifications/me/seen").with(as(ana)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new SeenRequest(List.of(news))))).andExpect(status().isNoContent());
    }

    private void markSeenElsewhere(JsonNode shown) {
        try {
            seen(shown);
        } catch (Exception failure) {
            throw new IllegalStateException(failure);
        }
    }

    private JsonNode bell() throws Exception {
        return body(mvc.perform(get("/api/notifications/me").with(as(ana))).andExpect(status().isOk()));
    }

    private JsonNode cardsInBell() throws Exception {
        return bell().at("/expiringCards");
    }

    private boolean isNew() throws Exception {
        return bell().at("/expiringCards/0/isNew").booleanValue();
    }

    private LocalDateTime newsAt() {
        return jdbc.queryForObject("select news_at from app.notification where user_id = ?", LocalDateTime.class, ana.getId());
    }

    private List<Map<String, Object>> rows() {
        return jdbc.queryForList("select * from app.notification where user_id = ?", ana.getId());
    }
}
