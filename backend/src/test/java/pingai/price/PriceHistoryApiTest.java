package pingai.price;

import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;

import pingai.support.ApiContract;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import static pingai.support.MigratedPostgres.Database.runAsWorker;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// The backend may only read the prices schema, so the rows go in as the worker, which writes them on a server.
@MigratedPostgres
class PriceHistoryApiTest extends FullStackTest {

    static final String MILK = "3850000000001";

    @BeforeEach
    void importHistory() throws SQLException {
        runAsWorker("""
                insert into prices.chain (id, code, first_seen) overriding system value values
                    (901, 'konzum', '2026-01-01'), (902, 'spar', '2026-01-01');
                insert into prices.chain_day (chain_id, data_date, archive_updated, price_rows, stores, partial) values
                    (901, '2026-12-01', now(), 3, 2, false), (901, '2026-12-02', now(), 3, 2, false),
                    (901, '2026-12-04', now(), 1, 1, true), (901, '2026-12-05', now(), 3, 2, false),
                    (902, '2026-12-03', now(), 1, 1, false), (902, '2026-12-04', now(), 1, 1, false),
                    (902, '2026-12-05', now(), 1, 1, false);
                insert into prices.archive_version (data_date, updated, size, etag, imported_at, chains) values
                    ('2026-12-05', '2026-12-05T14:07:32Z', 1, null, now(), '[]');
                insert into prices.product (id, key) overriding system value values (921, '3850000000001');
                insert into prices.chain_product (id, chain_id, code, product_id, barcode, first_seen) overriding system value values
                    (931, 901, '100', 921, '3850000000001', '2026-01-01'), (932, 901, '101', 921, '3850000000001', '2026-01-01'),
                    (933, 902, '200', 921, '3850000000001', '2026-01-01');
                insert into prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores) values
                    (931, '2026-11-20', 100, 90, 110, 2), (931, '2026-12-04', 120, 120, 120, 2),
                    (932, '2026-12-02', 130, 130, 130, 1), (932, '2026-12-05', null, null, null, 0),
                    (933, '2026-12-03', 150, 150, 150, 1);
                """);
    }

    @AfterEach
    void removeTheImport() throws SQLException {
        runAsWorker("""
                delete from catalogue.product_link;
                delete from prices.chain_price_history; delete from prices.chain_product; delete from prices.product;
                delete from prices.chain_day; delete from prices.archive_version; delete from prices.chain;
                """);
    }

    // "<day> <average> <lowest> <highest> <stores>", a dash for no price.
    private static List<String> points(JsonNode chain) {
        List<String> points = new ArrayList<>();

        for (JsonNode point : chain.path("points")) {
            points.add(String.join(" ", point.path("date").asString(), cents(point.path("avgPrice")),
                    cents(point.path("minPrice")), cents(point.path("maxPrice")), point.path("stores").asString()));
        }

        return points;
    }

    private static String cents(JsonNode money) {
        return money.isNull() ? "-" : money.path("amountCents").asString();
    }

    @Test
    void eachChainStartsAtItsPriceOnTheFirstDayAndAveragesItsCodesByStoreCount() throws Exception {
        JsonNode history = body(mvc.perform(get("/v1/price-history").param("keys", "0" + MILK).param("from", "2026-12-01"))
                .andExpect(status().isOk()));
        ApiContract.assertMatches("PriceHistoryDto", history);

        assertThat(history.path("from").asString()).isEqualTo("2026-12-01");
        assertThat(history.path("to").asString()).isEqualTo("2026-12-05");

        JsonNode milk = history.path("items").get(0);
        assertThat(milk.path("key").asString()).isEqualTo(MILK);
        assertThat(milk.path("chains").get(0).path("chain").asString()).isEqualTo("konzum");
        assertThat(points(milk.path("chains").get(0))).containsExactly(
                "2026-12-01 100 90 110 2",
                "2026-12-02 110 90 130 3",
                "2026-12-04 123 120 130 3",
                "2026-12-05 120 120 120 2");
        assertThat(points(milk.path("chains").get(1))).containsExactly("2026-12-03 150 150 150 1");

        // Konzum had no file on 12-03 and a partial one on 12-04; Spar's first file was on 12-03.
        assertThat(history.path("coverage").get(0).path("chain").asString()).isEqualTo("konzum");
        assertThat(history.path("coverage").get(0).path("missingDates").toString())
                .isEqualTo("[\"2026-12-03\",\"2026-12-04\"]");
        assertThat(history.path("coverage").get(1).path("missingDates")).isEmpty();
    }

    @Test
    void aLinkedKeyCarriesTheHistoryOfEveryKeyOfItsProduct() throws Exception {
        // Spar sold the milk under an older barcode until 12-03; the two are linked by an owner verdict.
        runAsWorker("""
                insert into prices.product (id, key) overriding system value values (922, '3850000000002');
                insert into prices.chain_product (id, chain_id, code, product_id, barcode, first_seen, replaced_on)
                overriding system value values (934, 902, '200', 922, '3850000000002', '2026-01-01', '2026-12-03');
                insert into prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores)
                values (934, '2026-11-28', 140, 140, 140, 1), (934, '2026-12-03', null, null, null, 0);
                insert into catalogue.product_link (member_key, product_key, method, from_day)
                values ('3850000000002', '3850000000001', 'owner', '2026-12-12');
                """);

        JsonNode history = body(mvc.perform(get("/v1/price-history").param("keys", MILK).param("from", "2026-12-01"))
                .andExpect(status().isOk()));
        ApiContract.assertMatches("PriceHistoryDto", history);

        JsonNode milk = history.path("items").get(0);
        assertThat(milk.path("canonicalKey").asString()).isEqualTo(MILK);
        assertThat(points(milk.path("chains").get(1))).containsExactly("2026-12-01 140 140 140 1", "2026-12-03 150 150 150 1");

        JsonNode older = body(mvc.perform(get("/v1/price-history").param("keys", "3850000000002").param("from", "2026-12-01"))
                .andExpect(status().isOk())).path("items").get(0);
        assertThat(older.path("key").asString()).isEqualTo("3850000000002");
        assertThat(older.path("canonicalKey").asString()).isEqualTo(MILK);
        assertThat(older.path("chains")).hasSize(2);
    }

    @Test
    void aChainThatStoppedSellingEndsWithAPointWithoutPrice() throws Exception {
        runAsWorker("insert into prices.chain_price_history values (933, '2026-12-05', null, null, null, 0)");

        JsonNode history = body(mvc.perform(get("/v1/price-history").param("keys", MILK).param("from", "2026-12-04"))
                .andExpect(status().isOk()));

        assertThat(points(history.path("items").get(0).path("chains").get(1)))
                .containsExactly("2026-12-04 150 150 150 1", "2026-12-05 - - - 0");
    }

    @Test
    void twoCodesPricedBeforeTheRangeMeetOnItsFirstDay() throws Exception {
        runAsWorker("insert into prices.chain_price_history values (932, '2026-11-25', 160, 160, 160, 2)");

        JsonNode history = body(mvc.perform(get("/v1/price-history").param("keys", MILK).param("from", "2026-12-01"))
                .andExpect(status().isOk()));

        assertThat(points(history.path("items").get(0).path("chains").get(0)))
                .startsWith("2026-12-01 130 90 160 4", "2026-12-02 110 90 130 3");
    }

    @Test
    void aRangeBeforeTheFirstFileStartsOnIt() throws Exception {
        JsonNode history = body(mvc.perform(get("/v1/price-history").param("keys", MILK).param("from", "-5000-01-01"))
                .andExpect(status().isOk()));

        assertThat(history.path("from").asString()).isEqualTo("2026-12-01");
    }

    @Test
    void aRangeAfterTheNewestDayStartsOnIt() throws Exception {
        JsonNode history = body(mvc.perform(get("/v1/price-history").param("keys", MILK + ",3850000000999")
                        .param("from", "2026-12-20"))
                .andExpect(status().isOk()));

        assertThat(history.path("from").asString()).isEqualTo("2026-12-05");
        assertThat(history.path("items")).hasSize(1);
        assertThat(points(history.path("items").get(0).path("chains").get(0)))
                .containsExactly("2026-12-05 120 120 120 2");
    }

    @Test
    void refusesNoProductsOrMoreThanAHundredAndAnswersUnavailableBeforeTheFirstImport() throws Exception {
        String tooMany = String.join(",", IntStream.rangeClosed(1, 101).mapToObj(n -> "38500000" + n).toList());

        mvc.perform(get("/v1/price-history").param("keys", " , ").param("from", "2026-12-01"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/v1/price-history").param("keys", tooMany).param("from", "2026-12-01"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/v1/price-history").param("keys", MILK).param("from", "yesterday"))
                .andExpect(status().isBadRequest());

        runAsWorker("delete from prices.archive_version");

        mvc.perform(get("/v1/price-history").param("keys", MILK).param("from", "2026-12-01"))
                .andExpect(status().isServiceUnavailable());
    }
}
