package pingai.price.chains;

import java.sql.SQLException;

import pingai.support.ApiContract;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static pingai.support.MigratedPostgres.Database.runAsWorker;

@MigratedPostgres
class ChainApiTest extends FullStackTest {

    // Konzum is a day old, Spar three days, and Ntl left two months ago.
    private void importWithNewestDay(int daysAgo) throws SQLException {
        runAsWorker("""
                insert into prices.chain (id, code, first_seen) overriding system value values
                    (901, 'konzum', '2026-01-01'), (902, 'spar', '2026-01-01'), (903, 'ntl', '2026-01-01');
                insert into prices.chain_day (chain_id, data_date, archive_updated, price_rows, stores)
                select v.chain, (now() at time zone 'Europe/Zagreb')::date - v.days, now(), v.prices, v.stores
                from (values (901, %1$d, 300, 20), (901, %1$d + 1, 200, 19), (902, %1$d + 2, 100, 9), (902, %1$d, 0, 0),
                             (903, 60, 50, 5)) as v(chain, days, prices, stores);
                insert into prices.archive_version (data_date, updated, size, etag, imported_at, chains)
                values (current_date, now(), 1, null, now(), '[]');
                """.formatted(daysAgo));
    }

    @AfterEach
    void removeTheImport() throws SQLException {
        runAsWorker("delete from prices.chain_day; delete from prices.archive_version; delete from prices.chain;");
    }

    @Test
    void listsEachChainWithTheCountsOfItsNewestDayWithPrices() throws Exception {
        importWithNewestDay(1);

        JsonNode chains = body(mvc.perform(get("/v1/chains")).andExpect(status().isOk()));
        ApiContract.assertMatches("ChainsDto", chains);

        assertThat(chains.at("/items/0/chain").asString()).isEqualTo("konzum");
        assertThat(chains.at("/items/0/prices").asInt()).isEqualTo(300);
        assertThat(chains.at("/items/0/stores").asInt()).isEqualTo(20);
        // Spar's newest file was empty, so the day before it counts.
        assertThat(chains.at("/items/2/chain").asString()).isEqualTo("spar");
        assertThat(chains.at("/items/2/prices").asInt()).isEqualTo(100);
    }

    @Test
    void marksOldChainsAndStaysOkWhileAnyChainIsCurrent() throws Exception {
        importWithNewestDay(1);

        JsonNode freshness = body(mvc.perform(get("/v1/freshness")).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store")));
        ApiContract.assertMatches("FreshnessDto", freshness);

        assertThat(freshness.path("status").asString()).isEqualTo("ok");
        assertThat(freshness.path("chains")).hasSize(2);
        assertThat(freshness.at("/chains/0/stale").asBoolean()).isFalse();
        assertThat(freshness.at("/chains/1/stale").asBoolean()).isTrue();
    }

    @Test
    void isStaleOnceEveryChainIsTwoDaysOld() throws Exception {
        importWithNewestDay(2);

        JsonNode freshness = body(mvc.perform(get("/v1/freshness")).andExpect(status().isOk()));

        assertThat(freshness.path("status").asString()).isEqualTo("stale");
    }

    @Test
    void answersServiceUnavailableBeforeTheFirstImport() throws Exception {
        mvc.perform(get("/v1/chains")).andExpect(status().isServiceUnavailable());
        mvc.perform(get("/v1/freshness")).andExpect(status().isServiceUnavailable());
    }
}
