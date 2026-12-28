package pingai.price.basket;

import java.sql.SQLException;

import pingai.support.ApiContract;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import tools.jackson.databind.JsonNode;

import static pingai.support.MigratedPostgres.Database.changeStorePrices;
import static pingai.support.MigratedPostgres.Database.markPriceGroupsCurrent;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@MigratedPostgres
class BasketPlanApiTest extends FullStackTest {

    private static final String MILK = "3850000000001";
    private static final String BREAD = "3850000000002";

    @BeforeEach
    void importTwoZagrebStoresAndOneInSplit() throws SQLException {
        changeStorePrices("""
                insert into prices.chain (id, code, first_seen) overriding system value values
                    (901, 'konzum', '2026-01-01'), (902, 'spar', '2026-01-01');
                insert into prices.chain_day (chain_id, data_date, archive_updated, price_rows, stores) values
                    (901, '2026-12-07', now(), 4, 2), (902, '2026-12-07', now(), 2, 1);
                insert into prices.archive_version (data_date, updated, size, etag, imported_at, chains) values
                    ('2026-12-07', '2026-12-07T14:07:32Z', 1, null, now(), '[]');
                insert into prices.store (id, chain_id, code, type, address, city, zipcode, first_seen, lat, lon, pin_source)
                overriding system value values
                    (911, 901, 'K1', 'supermarket', 'Ilica 1', 'Zagreb', '10000', '2026-01-01', 45.8131, 15.9772, 'dgu'),
                    (912, 901, 'K2', 'supermarket', 'Riva 2', 'Split', '21000', '2026-01-01', 43.5081, 16.4402, 'dgu'),
                    (913, 902, 'S1', null, 'Avenija Dubrovnik 16', 'Zagreb', null, '2026-01-01', 45.7760, 15.9570, 'dgu');
                insert into prices.product (id, key) overriding system value values (921, '3850000000001'), (922, '3850000000002');
                insert into prices.chain_product (id, chain_id, code, product_id, barcode, name, first_seen)
                overriding system value values
                    (931, 901, '100', 921, '3850000000001', 'MLIJEKO 1L', '2026-01-01'),
                    (932, 901, '101', 922, '3850000000002', 'KRUH', '2026-01-01'),
                    (933, 902, '200', 921, '3850000000001', 'Mlijeko 1 l', '2026-01-01'),
                    (934, 902, '201', 922, '3850000000002', 'Kruh', '2026-01-01');
                insert into prices.current_price (chain_product_id, store_id, price_cents, special_cents, available, changed_on) values
                    (931, 911, 129, 99, true, '2026-12-07'),
                    (932, 911, 300, null, true, '2026-12-07'),
                    (931, 912, 10, null, true, '2026-12-07'),
                    (932, 912, 10, null, true, '2026-12-07'),
                    (933, 913, 135, null, true, '2026-12-07'),
                    (934, 913, 150, null, true, '2026-12-07');
                """);
        markPriceGroupsCurrent();
    }

    @AfterEach
    void removeTheImport() throws SQLException {
        changeStorePrices("""
                delete from prices.price_group_state;
                delete from prices.current_price; delete from prices.chain_product; delete from prices.product;
                delete from prices.store; delete from prices.chain_day; delete from prices.archive_version; delete from prices.chain;
                """);
    }

    private JsonNode plan(String items, String radiusKm) throws Exception {
        return body(mvc.perform(post("/v1/basket-plans").contentType(MediaType.APPLICATION_JSON).content("""
                {"items": %s, "chains": null, "lat": 45.8130, "lon": 15.9775, "radiusKm": %s}
                """.formatted(items, radiusKm)))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store")));
    }

    @Test
    void ranksNearbyStoresAndSplitsWhenTheSecondStopSavesTenPercent() throws Exception {
        // Two litres of milk and a bread: Spar 4.20 EUR, Konzum 4.98 EUR; milk at Konzum and bread at Spar 3.48 EUR.
        JsonNode plan = plan("""
                [{"key": "%s", "amount": 2}, {"key": "%s", "amount": 1}]
                """.formatted(MILK, BREAD), "10");
        ApiContract.assertMatches("BasketPlanDto", plan);

        assertThat(plan.path("itemCount").asInt()).isEqualTo(2);
        assertThat(plan.path("stores")).extracting(store -> store.path("store").path("code").asString())
                .containsExactly("S1", "K1");
        assertThat(plan.path("stores").get(0).path("total").path("amountCents").asLong()).isEqualTo(420);

        // Spar's lines: two litres of milk at 1.35 EUR and a bread at 1.50 EUR.
        JsonNode milkAtSpar = plan.path("stores").get(0).path("lines").get(0);
        assertThat(milkAtSpar.path("key").asString()).isEqualTo(MILK);
        assertThat(milkAtSpar.path("unitPrice").path("amountCents").asLong()).isEqualTo(135);
        assertThat(milkAtSpar.path("total").path("amountCents").asLong()).isEqualTo(270);
        assertThat(plan.path("stores").get(0).path("lines")).hasSize(2);

        JsonNode split = plan.path("split");
        assertThat(split.path("total").path("amountCents").asLong()).isEqualTo(348);
        assertThat(split.path("saving").path("amountCents").asLong()).isEqualTo(72);
        assertThat(split.path("savingPercent").asDouble()).isEqualTo(17.1);
        assertThat(split.path("stops").get(0).path("keys").get(0).asString()).isEqualTo(BREAD);
        assertThat(split.path("stops").get(1).path("keys").get(0).asString()).isEqualTo(MILK);
    }

    @Test
    void namesTheItemsAStoreLacksAndLeavesFarStoresOut() throws Exception {
        changeStorePrices("delete from prices.current_price where chain_product_id = 932;");

        JsonNode plan = plan("""
                [{"key": "%s", "amount": 1}, {"key": "%s", "amount": 1}]
                """.formatted(MILK, BREAD), "10");

        // Spar has both for 2.85 EUR; Konzum's cheaper milk saves 0.36 EUR (12.6%), but only on items Spar carries.
        JsonNode konzum = plan.path("stores").get(1);
        assertThat(konzum.path("itemsFound").asInt()).isEqualTo(1);
        assertThat(konzum.path("missingKeys").get(0).asString()).isEqualTo(BREAD);
        assertThat(plan.path("split").path("saving").path("amountCents").asLong()).isEqualTo(36);

        // Split's very cheap store is 260 km away and never counts.
        assertThat(plan.path("stores")).hasSize(2);
    }

    @Test
    void readsAPaddedBarcodeAsTheSameProduct() throws Exception {
        // A scanner's GTIN-14 for the same milk: both lines merge into three litres, 3 x 0.99 EUR at Konzum.
        JsonNode plan = plan("""
                [{"key": "0%s", "amount": 2}, {"key": "%s", "amount": 1}]
                """.formatted(MILK, MILK), "10");

        assertThat(plan.path("itemCount").asInt()).isEqualTo(1);
        assertThat(plan.path("stores")).extracting(store -> store.path("total").path("amountCents").asLong())
                .containsExactly(297L, 405L);
    }
}
