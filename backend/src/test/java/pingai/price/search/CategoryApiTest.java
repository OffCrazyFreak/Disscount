package pingai.price.search;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import pingai.support.ApiContract;
import pingai.support.DatabaseRoles;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;

import static pingai.support.MigratedPostgres.Database.recordPriceHistory;
import static pingai.support.MigratedPostgres.Database.changeStorePrices;
import static pingai.support.MigratedPostgres.Database.markPriceGroupsCurrent;
import static pingai.support.MigratedPostgres.Database.runAsWorker;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// The worker writes the search table after an import; here the rows go in as the worker would leave them.
@MigratedPostgres
class CategoryApiTest extends FullStackTest {

    @BeforeEach
    void buildTheSearchTable() throws SQLException {
        changeStorePrices("""
                insert into prices.chain (id, code, first_seen) overriding system value values
                    (901, 'konzum', '2026-01-01'), (902, 'spar', '2026-01-01');
                insert into prices.chain_day (chain_id, data_date, archive_updated, price_rows, stores) values
                    (901, '2026-12-07', now(), 3, 1), (902, '2026-12-07', now(), 1, 1);
                insert into prices.archive_version (data_date, updated, size, etag, imported_at, chains) values
                    ('2026-12-07', '2026-12-07T14:07:32Z', 1, null, now(), '[]');
                insert into prices.store (id, chain_id, code, first_seen) overriding system value values
                    (911, 901, 'K1', '2026-01-01'), (912, 902, 'S1', '2026-01-01');
                insert into prices.product (id, key) overriding system value values (921, '3850000000001');
                insert into prices.chain_product (id, chain_id, code, product_id, barcode, name, first_seen)
                overriding system value values
                    (931, 901, '1', 921, '3850000000001', 'MLIJEKO TRAJNO 2,8% 1L', '2026-01-01'),
                    (932, 902, '2', 921, '3850000000001', 'Mlijeko trajno 1 l', '2026-01-01');
                insert into prices.current_price (chain_product_id, store_id, price_cents, special_cents, available, changed_on)
                values (931, 911, 129, null, true, '2026-12-07'), (932, 912, 135, null, true, '2026-12-07');
                insert into catalogue.aisle (id, position, name_hr, name_en, taxonomy_version) values
                    ('dairy', 0, 'Mliječni proizvodi', 'Dairy', '2'), ('kitchen', 1, 'Kuhinja', 'Kitchen', '2');
                insert into catalogue.product_type (id, aisle_id, position, name_hr, name_en, terms_hr, taxonomy_version) values
                    ('milk', 'dairy', 0, 'Mlijeko', 'Milk', '{}', '2'),
                    ('flavoured-milk', 'dairy', 1, 'Mliječni napitci', 'Flavoured milk', '{}', '2'),
                    ('jugs', 'kitchen', 0, 'Vrčevi', 'Jugs', '{}', '2');
                insert into prices.search_product
                    (key, name, brand, type_id, aisle_id, type_sure, type_rank, aisle_rank, chain_ids, stores, min_cents,
                     folded_name, document) values
                    ('3850000000001', 'Mlijeko trajno 2,8% 1L', null, 'milk', 'dairy', true, 2, 3, '{901,902}', 2, 129,
                     'mlijeko trajno 2 8 1l', ''),
                    ('3850000000003', 'ČOKOLADNO MLIJEKO 0,5L', null, 'flavoured-milk', 'dairy', true, 1, 2, '{901}', 1, 99,
                     'cokoladno mlijeko 0 5l', ''),
                    ('3850000000004', 'MLIJEKO SVJEŽE 0,5L', null, 'milk', 'dairy', true, 1, 1, '{901}', 3, 89,
                     'mlijeko svjeze 0 5l', ''),
                    ('3850000000005', 'MLIJEKO ZA KAVU', null, 'milk', 'dairy', false, null, null, '{901,902}', 9, 59,
                     'mlijeko za kavu', '');
                insert into prices.search_state values (now());
                """);
        recordPriceHistory();
        markPriceGroupsCurrent();
    }

    @AfterEach
    void removeTheImport() throws SQLException {
        changeStorePrices("""
                delete from prices.price_group_state;
                delete from catalogue.product_link; delete from prices.search_product; delete from prices.search_state;
                delete from catalogue.product_type; delete from catalogue.aisle; delete from prices.chain_price_history; delete from prices.current_price;
                delete from prices.chain_product; delete from prices.product; delete from prices.store;
                delete from prices.chain_day; delete from prices.archive_version; delete from prices.chain;
                """);
    }

    private List<String> keys(JsonNode result) {
        List<String> keys = new ArrayList<>();

        for (JsonNode hit : result.path("items")) keys.add(hit.path("key").asString());

        return keys;
    }

    @Test
    void countsOnlySureProductsPerTypeAndSlugsTheCroatianNames() throws Exception {
        JsonNode tree = body(mvc.perform(get("/v1/categories")).andExpect(status().isOk()));
        ApiContract.assertMatches("CategoriesDto", tree);

        JsonNode dairy = tree.path("aisles").get(0);
        assertThat(dairy.path("slug").asString()).isEqualTo("mlijecni-proizvodi");
        assertThat(dairy.path("products").asLong()).isEqualTo(3);
        assertThat(dairy.path("types").get(0).path("slug").asString()).isEqualTo("mlijeko");
        assertThat(dairy.path("types").get(0).path("products").asLong()).isEqualTo(2);
        assertThat(tree.path("aisles").get(1).path("types").get(0).path("products").asLong()).isZero();
    }

    @Test
    void listsAnAisleOrATypeInTheWorkersOrder() throws Exception {
        JsonNode aisle = body(mvc.perform(get("/v1/categories/dairy/products")).andExpect(status().isOk()));
        ApiContract.assertMatches("CategoryProductsDto", aisle);

        // The coffee milk is only a guess under 70%, so no page lists it.
        assertThat(keys(aisle)).containsExactly("3850000000004", "3850000000003", "3850000000001");
        assertThat(aisle.path("total").asLong()).isEqualTo(3);
        assertThat(aisle.path("items").get(2).path("chains")).hasSize(2);

        JsonNode milk = body(mvc.perform(get("/v1/categories/dairy/products").param("type", "milk").param("sort", "price_asc"))
                .andExpect(status().isOk()));
        assertThat(keys(milk)).containsExactly("3850000000004", "3850000000001");
    }

    @Test
    void givesEveryAislesFirstProductsInOneAnswer() throws Exception {
        JsonNode first = body(mvc.perform(get("/v1/categories/first-products").param("size", "2")).andExpect(status().isOk()));
        ApiContract.assertMatches("FirstProductsDto", first);

        JsonNode dairy = first.path("aisles").get(0);
        assertThat(dairy.path("aisleId").asString()).isEqualTo("dairy");
        assertThat(keys(dairy)).containsExactly("3850000000004", "3850000000003");
        assertThat(first.path("aisles").get(1).path("items")).isEmpty();

        mvc.perform(get("/v1/categories/first-products").param("size", "11")).andExpect(status().isBadRequest());
    }

    @Test
    void turnsAwayAFourthFirstPageAfterAWaitButKeepsASlotForDeepPages() throws Exception {
        // Loads the category tree first, so each held listing waits on the search table and not on the tree's lock.
        mvc.perform(get("/v1/categories/dairy/products")).andExpect(status().isOk());

        ExecutorService callers = Executors.newFixedThreadPool(5);
        try (Connection worker = DatabaseRoles.connect(MigratedPostgres.Database.postgres(),
                MigratedPostgres.Database.postgres().getDatabaseName(), DatabaseRoles.WORKER)) {
            worker.setAutoCommit(false);
            worker.createStatement().execute("lock table prices.search_product in access exclusive mode");

            List<Future<Integer>> held = new ArrayList<>();
            for (int i = 0; i < 3; i++) held.add(callers.submit(() -> listingStatus("0")));
            awaitLockWaiters(worker, 3);

            // A deep page has its own slot, so it gets through to the locked table while the first pages are full.
            held.add(callers.submit(() -> listingStatus("3")));
            awaitLockWaiters(worker, 4);

            // Without the cap this one would wait on the held lock, so it runs aside and the lock goes either way.
            Future<MvcResult> fourth = callers.submit(() -> mvc.perform(get("/v1/categories/dairy/products")).andReturn());
            MvcResult busy;
            try {
                busy = fourth.get(10, TimeUnit.SECONDS);
            } finally {
                worker.rollback();
            }

            assertThat(busy.getResponse().getStatus()).isEqualTo(429);
            assertThat(busy.getResponse().getHeader(HttpHeaders.RETRY_AFTER)).isEqualTo("5");
            assertThat(busy.getResponse().getContentAsString(StandardCharsets.UTF_8)).contains("Upravo je puno posjeta");
            for (Future<Integer> listing : held) assertThat(listing.get(30, TimeUnit.SECONDS)).isEqualTo(200);
        } finally {
            callers.shutdownNow();
        }
    }

    private int listingStatus(String page) throws Exception {
        return mvc.perform(get("/v1/categories/dairy/products").param("page", page)).andReturn().getResponse().getStatus();
    }

    private static void awaitLockWaiters(Connection worker, int count) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);

        while (System.nanoTime() < deadline) {
            try (ResultSet rs = worker.createStatement().executeQuery(
                    "select count(*) from pg_locks where not granted")) {
                rs.next();
                if (rs.getInt(1) >= count) return;
            }
            Thread.sleep(50);
        }

        throw new AssertionError("fewer than " + count + " listings reached the locked search table");
    }

    @Test
    void refusesAnUnknownAisleATypeOutsideItAndATooDeepPage() throws Exception {
        mvc.perform(get("/v1/categories/nowhere/products")).andExpect(status().isNotFound());
        mvc.perform(get("/v1/categories/kitchen/products").param("type", "milk")).andExpect(status().isNotFound());
        mvc.perform(get("/v1/categories/dairy/products").param("page", "2501")).andExpect(status().isBadRequest());
    }

    @Test
    void placesAProductAndItsLinkedBarcodeUnderTheirType() throws Exception {
        runAsWorker("""
                insert into catalogue.product_link (member_key, product_key, method, from_day)
                values ('3850000000009', '3850000000001', 'owner', '2026-12-12')
                """);

        JsonNode linked = body(mvc.perform(get("/v1/products/3850000000009/category")).andExpect(status().isOk()));
        ApiContract.assertMatches("ProductTaxonomyDto", linked);
        assertThat(linked.path("key").asString()).isEqualTo("3850000000001");
        assertThat(linked.path("typeId").asString()).isEqualTo("milk");

        mvc.perform(get("/v1/products/3850000000005/category")).andExpect(status().isNotFound());
    }

    @Test
    void aProductLookupCarriesItsAisleOnlyWhereTheCategoryPagesListIt() throws Exception {
        runAsWorker("""
                insert into prices.product (id, key) overriding system value values (922, '3850000000005');
                insert into prices.chain_product (id, chain_id, code, product_id, barcode, name, first_seen)
                overriding system value values (933, 901, '5', 922, '3850000000005', 'MLIJEKO ZA KAVU', '2026-01-01');
                """);

        JsonNode placed = body(mvc.perform(get("/v1/products/3850000000001")).andExpect(status().isOk()));
        ApiContract.assertMatches("PriceProductDto", placed);
        assertThat(placed.path("aisleId").asString()).isEqualTo("dairy");
        assertThat(placed.path("typeId").asString()).isEqualTo("milk");

        JsonNode unsure = body(mvc.perform(get("/v1/products/3850000000005")).andExpect(status().isOk()));
        assertThat(unsure.path("aisleId").isNull()).isTrue();
        assertThat(unsure.path("typeId").isNull()).isTrue();
    }
}
