package pingai.notification;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;

import pingai.notification.SeenRequest.ShownNews;
import pingai.support.ApiContract;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import pingai.user.User;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The rows are written with the price worker's login and in its shape, as in production. */
@MigratedPostgres
class BellApiTest extends FullStackTest {

    private static final String MILK = "3850000000015";
    private static final String OLD_MILK = "3850000000022";

    @Autowired JdbcTemplate jdbc;

    private User ana;
    private User ivo;

    @BeforeEach
    void setUp() throws Exception {
        ana = newUser("ana");
        ivo = newUser("ivo");
        watch(ana, MILK);
        watch(ivo, MILK);
        state(ana, MILK, "240, 230, 300");
    }

    @AfterEach
    void unlink() throws Exception {
        MigratedPostgres.Database.runAsWorker("delete from catalogue.product_link where member_key = '" + OLD_MILK + "'");
    }

    @Test
    void answersARunningOfferWithEveryShopAndTheWatchedPrice() throws Exception {
        UUID offer = offer(ana, MILK, "'2026-12-24 08:00:00.123456'", "null");

        JsonNode bell = bellOf(ana);

        ApiContract.assertMatches("BellDto", bell);
        assertThat(bell.at("/priceDrops/0")).isEqualTo(json.readTree("""
                {"id": "%s", "productApiIds": ["%s"], "name": "Mlijeko", "sizeAmount": 1, "sizeUnit": "l", "usualCents": 300,
                 "shops": [{"chain": "konzum", "avgCents": 240, "lowestCents": 230, "isSale": true}], "isNew": true, "newsAt": "2026-12-24T08:00:00.123456"}
                """.formatted(offer, MILK)));
        assertThat(bell.at("/watchedPrices")).isEqualTo(json.readTree("""
                [{"productApiId": "%s", "bestAvgCents": 240, "bestLowestCents": 230, "usualCents": 300}]
                """.formatted(MILK)));
        assertThat(bellOf(ivo).at("/priceDrops")).isEmpty();
    }

    @Test
    void aSilentOfferIsShownButNotNew() throws Exception {
        offer(ana, MILK, "null", "null");

        assertThat(bellOf(ana).at("/priceDrops/0/isNew").booleanValue()).isFalse();
    }

    @Test
    void leavesOutEndedOffersAndRemovedWatches() throws Exception {
        offer(ana, MILK, "now()", "now()");
        assertThat(bellOf(ana).at("/priceDrops")).isEmpty();

        offer(ana, MILK, "now()", "null");
        jdbc.update("update app.watchlist_item set deleted_at = now() where user_id = ?", ana.getId());

        JsonNode bell = bellOf(ana);
        assertThat(bell.at("/priceDrops")).isEmpty();
        assertThat(bell.at("/watchedPrices")).isEmpty();
    }

    @Test
    void anOfferAnswersUnderEveryBarcodeThePersonWatches() throws Exception {
        watch(ana, OLD_MILK);
        MigratedPostgres.Database.runAsWorker("insert into catalogue.product_link (member_key, product_key, method, from_day) "
                + "values ('" + OLD_MILK + "', '" + MILK + "', 'owner', current_date)");
        offer(ana, MILK, "now()", "null");

        JsonNode bell = bellOf(ana);

        assertThat(bell.at("/priceDrops")).hasSize(1);
        assertThat(bell.at("/priceDrops/0/productApiIds")).isEqualTo(json.valueToTree(List.of(MILK, OLD_MILK)));
        assertThat(bell.at("/watchedPrices")).hasSize(2);
    }

    @Test
    void aWatchWithoutAStateIsLeftOutAndUnknownPricesAreNull() throws Exception {
        assertThat(bellOf(ivo).at("/watchedPrices")).isEmpty();

        state(ivo, MILK, "null, null, null");

        JsonNode bell = bellOf(ivo);
        ApiContract.assertMatches("BellDto", bell);
        assertThat(bell.at("/watchedPrices/0/usualCents").isNull()).isTrue();
    }

    @Test
    void markingSeenTouchesOnlyTheCallersRowsAndKeepsTheFirstTime() throws Exception {
        UUID anas = offer(ana, MILK, "now()", "null");
        UUID ivos = offer(ivo, MILK, "now()", "null");

        markSeen(ana, shown(anas), shown(ivos), new ShownNews(UUID.randomUUID(), newsAt(anas)));

        assertThat(bellOf(ana).at("/priceDrops/0/isNew").booleanValue()).isFalse();
        assertThat(bellOf(ivo).at("/priceDrops/0/isNew").booleanValue()).isTrue();

        LocalDateTime first = seenAt(anas);
        markSeen(ana, shown(anas));
        assertThat(seenAt(anas)).isEqualTo(first);
    }

    @Test
    void aLowerPriceUnderTheSameRowStaysNewWhenOnlyTheOldOneWasShown() throws Exception {
        UUID offer = offer(ana, MILK, "now()", "null");
        ShownNews first = shown(offer);
        MigratedPostgres.Database.runAsWorker("update app.notification set news_at = news_at + interval '1 day' where id = '" + offer + "'");

        markSeen(ana, first);
        assertThat(bellOf(ana).at("/priceDrops/0/isNew").booleanValue()).isTrue();

        markSeen(ana, shown(offer));
        assertThat(bellOf(ana).at("/priceDrops/0/isNew").booleanValue()).isFalse();
    }

    @Test
    void refusesAVisitorAndTooManyIds() throws Exception {
        mvc.perform(get("/api/notifications/me")).andExpect(status().isUnauthorized());

        List<ShownNews> tooMany = Stream.generate(() -> new ShownNews(UUID.randomUUID(), LocalDateTime.now())).limit(501).toList();
        mvc.perform(put("/api/notifications/me/seen").with(as(ana)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new SeenRequest(tooMany)))).andExpect(status().isBadRequest());
    }

    private JsonNode bellOf(User user) throws Exception {
        return body(mvc.perform(get("/api/notifications/me").with(as(user))).andExpect(status().isOk()));
    }

    private void markSeen(User user, ShownNews... news) throws Exception {
        mvc.perform(put("/api/notifications/me/seen").with(as(user)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new SeenRequest(List.of(news))))).andExpect(status().isNoContent());
    }

    private ShownNews shown(UUID id) {
        return new ShownNews(id, newsAt(id));
    }

    private LocalDateTime newsAt(UUID id) {
        return jdbc.queryForObject("select news_at from app.notification where id = ?", LocalDateTime.class, id);
    }

    private LocalDateTime seenAt(UUID id) {
        return jdbc.queryForObject("select seen_at from app.notification where id = ?", LocalDateTime.class, id);
    }

    private void watch(User user, String key) {
        jdbc.update("insert into app.watchlist_item (id, user_id, product_api_id, watch_type, threshold_value, created_at) "
                + "values (?, ?, ?, 'PERCENTAGE', 10, now())", UUID.randomUUID(), user.getId(), key);
    }

    private static void state(User user, String key, String prices) throws Exception {
        MigratedPostgres.Database.runAsWorker("insert into app.watch_state (user_id, product_key, best_cents, lowest_cents, "
                + "usual_cents, on_offer, settings_hash) values ('" + user.getId() + "', '" + key + "', " + prices + ", false, 'hash')");
    }

    private static UUID offer(User user, String key, String newsAt, String endedAt) throws Exception {
        UUID id = UUID.randomUUID();
        MigratedPostgres.Database.runAsWorker("""
                insert into app.notification (id, user_id, kind, subject, data, created_at, news_at, ended_at)
                values ('%s', '%s', 'PRICE_DROP', '%s', '{"name": "Mlijeko", "sizeAmount": 1, "sizeUnit": "l",
                    "usualCents": 300, "priceDate": "2026-12-23",
                    "shops": [{"chain": "konzum", "avgCents": 240, "lowestCents": 230, "isSale": true}]}', now(), %s, %s);
                """.formatted(id, user.getId(), key, newsAt, endedAt));
        return id;
    }
}
