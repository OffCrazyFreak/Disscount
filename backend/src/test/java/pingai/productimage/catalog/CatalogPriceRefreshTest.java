package pingai.productimage.catalog;

import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import pingai.price.PricedProducts;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;

import static pingai.support.MigratedPostgres.Database.recordPriceHistory;
import static pingai.support.MigratedPostgres.Database.runAsWorker;
import static pingai.support.MigratedPostgres.Database.changeStorePrices;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The sitemap names only products some store offers now, so crawlers find a price on each. */
@MigratedPostgres
class CatalogPriceRefreshTest extends FullStackTest {

    static final String SOLD = "3850102101154";
    static final String UNAVAILABLE = "3850102101161";
    static final String DELISTED = "3850102101178";
    static final String UNKNOWN = "3850102101185";

    static final LocalDateTime IMPORTED = LocalDateTime.of(2026, 12, 11, 14, 9, 2);

    @Autowired PricedProducts prices;
    @Autowired CatalogStore store;
    @Autowired CatalogImportService imports;

    // Later than any committed row, so the window counts back from these rows alone.
    final LocalDate today = LocalDate.of(2036, 12, 11);

    @AfterEach
    void removeThePrices() throws SQLException {
        changeStorePrices("""
                delete from prices.chain_price_history; delete from prices.current_price; delete from prices.chain_product; delete from prices.product;
                delete from prices.price_group_state; delete from prices.store; delete from prices.chain_day; delete from prices.archive_version; delete from prices.chain;
                """);
    }

    @Test
    @Transactional
    void aLinkMoveWithoutAPriceChangeUpdatesBothMainPages() throws Exception {
        importPrices();
        store.store(Map.of(SOLD, new CatalogArchiveReader.Entry("MLIJEKO", null, Map.of("konzum", 1))), today);
        imports.refreshPricesNewerThan(null);
        try {
            linkTo(UNAVAILABLE);
            assertThat(store.changedLinkKeys()).contains(SOLD, UNAVAILABLE);
            assertThat(listedEans()).contains(UNAVAILABLE).doesNotContain(SOLD);

            linkTo(DELISTED);
            assertThat(store.changedLinkKeys()).containsExactlyInAnyOrder(SOLD, UNAVAILABLE, DELISTED);
            assertThat(store.changedLinkKeys()).isEmpty();
            assertThat(listedEans()).contains(DELISTED).doesNotContain(SOLD, UNAVAILABLE);
        } finally {
            runAsWorker("delete from catalogue.product_link where member_key = '" + SOLD + "'");
        }
    }

    private static void linkTo(String main) throws SQLException {
        runAsWorker("""
                insert into catalogue.product_link (member_key, product_key, method, from_day)
                values ('%s', '%s', 'owner', current_date)
                """.formatted(SOLD, main));
    }

    @Test
    @Transactional
    void staleGroupsWaitForRepairEvenWithoutAnotherArchive() throws Exception {
        importPrices();
        importCatalogue();
        runAsWorker("delete from prices.price_group; update prices.price_group_state set version = 'stale'");
        assertThat(imports.refreshPricesNewerThan(null)).isEmpty();

        changeStorePrices("update prices.current_price set price_cents = 119");
        runAsWorker("""
                update prices.price_group_state set version = '2026-12-11|2026-12-11T14:00:00.000Z',
                    filled_at = '2026-12-11T15:09:02Z'
                """);
        PriceRefreshResult repair = imports.refreshPricesNewerThan(IMPORTED).orElseThrow();
        assertThat(repair.pricesImportedAt()).isEqualTo(IMPORTED.plusHours(1));
        assertThat(repair.newlyListed()).contains(SOLD);
    }

    @Test
    @Transactional
    void linkedOffersListAndAnnounceOnlyTheMainProduct() throws Exception {
        linkTo(UNAVAILABLE);
        try {
            importPrices();
            importCatalogue();

            PriceRefreshResult first = imports.refreshPricesNewerThan(null).orElseThrow();
            assertThat(first.newlyListed()).contains(UNAVAILABLE).doesNotContain(SOLD);
            assertThat(listedEans()).containsOnlyOnce(UNAVAILABLE).doesNotContain(SOLD);

            changeStorePrices("update prices.current_price set available = true");
            PriceRefreshResult both = store.refreshPrices(IMPORTED.plusHours(1), prices.keys());
            assertThat(both.newlyListed()).doesNotContain(UNAVAILABLE, SOLD);
            assertThat(listedEans()).containsOnlyOnce(UNAVAILABLE).doesNotContain(SOLD);

            changeStorePrices("update prices.current_price set available = false");
            assertThat(store.refreshPrices(IMPORTED.plusHours(2), prices.keys()).droppedOut()).containsExactly(UNAVAILABLE);
        } finally {
            runAsWorker("delete from catalogue.product_link where member_key = '" + SOLD + "'");
        }
    }

    @Test
    @Transactional
    void onlyProductsAStoreOffersNowStayListed() throws Exception {
        importCatalogue();
        assertThat(listedEans()).contains(SOLD, UNAVAILABLE, DELISTED, UNKNOWN);

        importPrices();
        PriceRefreshResult result = imports.refreshPricesNewerThan(null).orElseThrow();

        assertThat(result.pricesImportedAt()).isEqualTo(IMPORTED);
        assertThat(result.droppedOut()).contains(UNAVAILABLE, DELISTED, UNKNOWN).doesNotContain(SOLD);
        assertThat(listedEans()).contains(SOLD).doesNotContain(UNAVAILABLE, DELISTED, UNKNOWN);

        assertThat(body(mvc.perform(get("/v1/products/" + SOLD))).path("chains")).hasSize(1);
        for (String gone : List.of(UNAVAILABLE, DELISTED)) {
            assertThat(body(mvc.perform(get("/v1/products/" + gone)).andExpect(status().isOk())).path("chains")).isEmpty();
        }
        mvc.perform(get("/v1/products/" + UNKNOWN)).andExpect(status().isNotFound());
    }

    @Test
    @Transactional
    void aProductReturnsToTheListsOnceAStoreOffersItAgain() throws Exception {
        importCatalogue();
        importPrices();
        imports.refreshPricesNewerThan(null);

        changeStorePrices("update prices.current_price set available = true");

        assertThat(store.refreshPrices(IMPORTED.plusHours(5), prices.keys()).newlyListed()).containsExactly(UNAVAILABLE);
        assertThat(listedEans()).contains(UNAVAILABLE);
    }

    @Test
    @Transactional
    void aNewCatalogueProductWaitsForItsPriceOncePricesAreImported() throws Exception {
        importPrices();

        CatalogImportResult catalogue = importCatalogue();
        assertThat(catalogue.newlyListed()).doesNotContain(SOLD);

        assertThat(imports.refreshPricesNewerThan(null).orElseThrow().newlyListed()).contains(SOLD);
    }

    @Test
    @Transactional
    void thePricesAreReadOncePerImport() throws Exception {
        assertThat(imports.refreshPricesNewerThan(null)).isEmpty();

        importPrices();

        assertThat(imports.refreshPricesNewerThan(IMPORTED)).isEmpty();
        assertThat(imports.refreshPricesNewerThan(IMPORTED.minusSeconds(1))).isPresent();
    }

    private CatalogImportResult importCatalogue() {
        CatalogArchiveReader.Entry milk =
                new CatalogArchiveReader.Entry("MLIJEKO", null, Map.of("konzum", 1));
        return store.store(Map.of(SOLD, milk, UNAVAILABLE, milk, DELISTED, milk, UNKNOWN, milk), today);
    }

    private static void importPrices() throws SQLException {
        changeStorePrices("""
                insert into prices.chain (id, code, first_seen) overriding system value values (971, 'konzum', '2026-01-01');
                insert into prices.chain_day (chain_id, data_date, archive_updated, price_rows, stores) values
                    (971, '2026-12-11', now(), 2, 1);
                insert into prices.archive_version (data_date, updated, size, etag, imported_at, chains) values
                    ('2026-12-11', '2026-12-11T14:00:00Z', 1, null, '2026-12-11T14:09:02Z', '[]');
                insert into prices.price_group_state (version, filled_at)
                    values ('2026-12-11|2026-12-11T14:00:00.000Z', '2026-12-11T14:09:02Z');
                insert into prices.store (id, chain_id, code, first_seen) overriding system value values (971, 971, 'K1', '2026-01-01');
                insert into prices.product (id, key) overriding system value values (971, '%s'), (972, '%s'), (973, '%s');
                insert into prices.chain_product (id, chain_id, code, product_id, name, first_seen) overriding system value values
                    (971, 971, '1', 971, 'Mlijeko', '2026-01-01'), (972, 971, '2', 972, 'Mlijeko', '2026-01-01'),
                    (973, 971, '3', 973, 'Mlijeko', '2026-01-01');
                insert into prices.current_price (chain_product_id, store_id, price_cents, available, changed_on) values
                    (971, 971, 129, null, '2026-12-11'), (972, 971, 129, false, '2026-12-11');
                """.formatted(SOLD, UNAVAILABLE, DELISTED));
        recordPriceHistory();
    }

    private List<String> listedEans() throws Exception {
        return json.readerForListOf(String.class).readValue(body(mvc.perform(get("/api/products/catalog/eans"))).path("eans"));
    }
}
