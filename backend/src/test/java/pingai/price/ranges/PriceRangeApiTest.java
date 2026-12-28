package pingai.price.ranges;

import java.sql.SQLException;

import pingai.support.ApiContract;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static pingai.support.MigratedPostgres.Database.changeStorePrices;
import static pingai.support.MigratedPostgres.Database.markPriceGroupsCurrent;
import static pingai.support.MigratedPostgres.Database.runAsWorker;

@MigratedPostgres
class PriceRangeApiTest extends FullStackTest {

    static final String MILK = "3850000000001";
    static final String BREAD = "3850000000018";

    // K1 sells the milk under two codes; Velika Gorica has the lowest price and Spar hides one it no longer has.
    @BeforeEach
    void importTwoChains() throws SQLException {
        changeStorePrices("""
                insert into prices.chain (id, code, first_seen) overriding system value values
                    (901, 'konzum', '2026-01-01'), (902, 'spar', '2026-01-01');
                insert into prices.archive_version (data_date, updated, size, etag, imported_at, chains) values
                    ('2026-12-07', '2026-12-07T14:07:32Z', 1, null, now(), '[]');
                insert into prices.store (id, chain_id, code, city, first_seen) overriding system value values
                    (911, 901, 'K1', 'Zagreb ', '2026-01-01'), (912, 901, 'K2', 'Velika Gorica', '2026-01-01'),
                    (913, 902, 'S1', 'Zagreb', '2026-01-01'), (914, 902, 'S2', 'Zagreb - Susedgrad', '2026-01-01');
                insert into prices.product (id, key) overriding system value values (921, '3850000000001'), (922, '3850000000018');
                insert into prices.chain_product (id, chain_id, code, product_id, name, first_seen) overriding system value values
                    (931, 901, '100', 921, 'Mlijeko', '2026-01-01'), (932, 901, '101', 921, 'Mlijeko', '2026-01-01'),
                    (933, 902, '200', 921, 'Mlijeko', '2026-01-01'), (934, 902, '201', 922, 'Kruh', '2026-01-01');
                insert into prices.current_price (chain_product_id, store_id, price_cents, special_cents, available, changed_on) values
                    (931, 911, 129, 99, true, '2026-12-07'), (932, 911, 149, null, true, '2026-12-07'),
                    (931, 912, 79, null, null, '2026-12-07'), (933, 913, 135, 0, true, '2026-12-07'),
                    (933, 914, 500, null, true, '2026-12-07'), (934, 913, 50, null, false, '2026-12-07');
                """);
        markPriceGroupsCurrent();
    }

    @AfterEach
    void removeTheImport() throws SQLException {
        changeStorePrices("""
                delete from prices.price_group_state;
                delete from prices.current_price; delete from prices.chain_product; delete from prices.product;
                delete from prices.store; delete from prices.archive_version; delete from prices.chain;
                """);
    }

    private ResultActions ask(String keys, String chains, String cities) throws Exception {
        return mvc.perform(post("/v1/price-ranges").contentType(MediaType.APPLICATION_JSON)
                .content("{\"keys\": [%s], \"chains\": [%s], \"cities\": [%s]}".formatted(keys, chains, cities)));
    }

    @Test
    void givesOneLowestAndHighestShelfPricePerProductOverExactTowns() throws Exception {
        // The answer has to come from price_group alone.
        runAsWorker("delete from prices.current_price");

        JsonNode zagreb = body(ask("\"0" + MILK + "\", \"" + BREAD + "\"", "\"konzum\", \"SPAR\"", "\"Zagreb\"")
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store")));
        ApiContract.assertMatches("PriceRangesDto", zagreb);

        // The bread is not on the shelf, and "Zagreb - Susedgrad" is another town.
        assertThat(zagreb.path("items")).hasSize(1);
        assertThat(zagreb.at("/items/0/productKey").asString()).isEqualTo(MILK);
        assertThat(zagreb.at("/items/0/minPrice/amountCents").asInt()).isEqualTo(99);
        assertThat(zagreb.at("/items/0/maxPrice/amountCents").asInt()).isEqualTo(135);

        JsonNode both = body(ask("\"" + MILK + "\"", "\"konzum\"", "\"Zagreb\", \"Velika Gorica\"").andExpect(status().isOk()));
        assertThat(both.at("/items/0/minPrice/amountCents").asInt()).isEqualTo(79);
        assertThat(both.at("/items/0/maxPrice/amountCents").asInt()).isEqualTo(99);
    }

    @Test
    void takesOnePageOfProductsAtMost() throws Exception {
        String page = "\"1\"" + ", \"1\"".repeat(99);

        ask(page, "\"spar\"", "\"Zagreb\"").andExpect(status().isOk());
        ask(page + ", \"1\"", "\"spar\"", "\"Zagreb\"").andExpect(status().isBadRequest());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"keys\": [], \"chains\": [\"spar\"], \"cities\": [\"Zagreb\"]}",
            "{\"keys\": [\"1\"], \"chains\": [\"spar\"], \"cities\": []}",
            "{\"keys\": [\"1\"], \"cities\": [\"Zagreb\"]}"})
    void refusesARequestWithoutProductsChainsOrTowns(String request) throws Exception {
        mvc.perform(post("/v1/price-ranges").contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isBadRequest());
    }
}
