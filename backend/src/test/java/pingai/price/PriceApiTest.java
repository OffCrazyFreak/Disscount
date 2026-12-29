package pingai.price;

import java.sql.SQLException;
import java.time.Duration;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import pingai.shared.errors.BadRequestException;
import pingai.support.ApiContract;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;

import static pingai.support.MigratedPostgres.Database.changeStorePrices;
import static pingai.support.MigratedPostgres.Database.markPriceGroupsCurrent;
import static pingai.support.MigratedPostgres.Database.recordPriceHistory;
import static pingai.support.MigratedPostgres.Database.runAsWorker;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// The backend may only read the prices schema, so the rows go in as the worker, which writes them on a server.
@MigratedPostgres
class PriceApiTest extends FullStackTest {

    @Autowired JdbcTemplate jdbc;
    @Autowired PricePageSlots slots;

    static final String MILK = "3850000000001";

    @BeforeEach
    void importTwoChains() throws SQLException {
        changeStorePrices("""
                insert into prices.chain (id, code, first_seen) overriding system value values
                    (901, 'konzum', '2026-01-01'), (902, 'spar', '2026-01-01');
                insert into prices.chain_day (chain_id, data_date, archive_updated, price_rows, stores) values
                    (901, '2026-12-06', now(), 3, 2), (901, '2026-12-07', now(), 3, 2), (902, '2026-12-06', now(), 2, 1);
                insert into prices.archive_version (data_date, updated, size, etag, imported_at, chains) values
                    ('2026-12-07', '2026-12-07T14:07:32Z', 1, null, now(), '[]');
                insert into prices.store (id, chain_id, code, type, address, city, zipcode, first_seen) overriding system value values
                    (911, 901, 'K1', 'supermarket', 'Ilica 1', 'Zagreb', '10000', '2026-01-01'),
                    (912, 901, 'K2', 'supermarket', 'Riva 2', 'Split', '21000', '2026-01-01'),
                    (913, 902, 'S1', null, 'Avenija Dubrovnik 16', 'ZAGREB', null, '2026-01-01');
                insert into prices.product (id, key) overriding system value values (921, '3850000000001'), (922, 'spar:999');
                insert into prices.chain_product (id, chain_id, code, product_id, barcode, name, brand, category, unit, quantity, first_seen)
                overriding system value values
                    (931, 901, '100', 921, '3850000000001', 'MLIJEKO TRAJNO 2,8% 1L', 'DUKAT', 'mlijeko', 'l', '1', '2026-01-01'),
                    (932, 901, '101', 921, '3850000000001', 'MLIJEKO', null, null, null, null, '2026-01-01'),
                    (933, 902, '200', 921, '3850000000001', 'Mlijeko 1 l', 'Dukat d.d.', null, 'l', '1', '2026-01-01'),
                    (934, 902, '999', 922, null, 'Vrećica', null, null, null, null, '2026-01-01');
                insert into prices.current_price (chain_product_id, store_id, price_cents, special_cents, available, changed_on) values
                    (931, 911, 129, 99, true, '2026-12-07'),
                    (931, 912, 139, null, null, '2026-12-07'),
                    (932, 911, 149, null, true, '2026-12-07'),
                    (933, 913, 135, 0, true, '2026-12-06'),
                    (934, 913, 50, null, false, '2026-12-06');
                """);
        recordPriceHistory();
        markPriceGroupsCurrent();
    }

    @AfterEach
    void removeTheImport() throws SQLException {
        changeStorePrices("""
                delete from prices.price_group_state;
                delete from catalogue.product_link; delete from catalogue.brand_label;
                delete from prices.search_product where key = '3850000000001';
                delete from prices.chain_price_history; delete from prices.current_price; delete from prices.chain_product; delete from prices.product;
                delete from prices.store; delete from prices.chain_day; delete from prices.archive_version; delete from prices.chain;
                """);
    }

    @Test
    void offersListEachStoresPriceAsOfItsChainsNewestDay() throws Exception {
        JsonNode offers = body(mvc.perform(get("/v1/offers").param("keys", "0" + MILK).param("city", "zag"))
                .andExpect(status().isOk()));
        ApiContract.assertMatches("OffersDto", offers);
        // Both go through KeptAnswers, which its own test covers.
        mvc.perform(get("/v1/offers").param("keys", MILK)).andExpect(header().string("CDN-Cache-Control", "no-store"));
        mvc.perform(get("/v1/products/" + MILK)).andExpect(header().string("CDN-Cache-Control", "no-store"));

        // K1 sells the milk under two codes and answers once, with the cheaper one.
        assertThat(offers.path("items")).hasSize(2);
        JsonNode konzum = offers.path("items").get(0);
        assertThat(konzum.path("productKey").asString()).isEqualTo(MILK);
        assertThat(konzum.path("store").path("code").asString()).isEqualTo("K1");
        assertThat(konzum.path("priceDate").asString()).isEqualTo("2026-12-07");
        assertThat(konzum.path("regularPrice").path("amountCents").asLong()).isEqualTo(129);
        assertThat(konzum.path("specialPrice").path("amountCents").asLong()).isEqualTo(99);

        // A zero special price means none, and Spar's newest file is from the day before.
        JsonNode spar = offers.path("items").get(1);
        assertThat(spar.path("specialPrice").isNull()).isTrue();
        assertThat(spar.path("priceDate").asString()).isEqualTo("2026-12-06");
        assertThat(offers.path("meta").path("version").asString()).isEqualTo("2026-12-07|2026-12-07T14:07:32Z");
    }

    @Test
    void refusesAnAnswerWithMorePricesThanTheLimitInsteadOfCuttingItShort() {
        var twoOffers = new PriceService(jdbc, 2, 0);
        var oneOffer = new PriceService(jdbc, 1, 0);

        assertThat(twoOffers.offers(List.of(MILK), List.of(), "zag").items()).hasSize(2);
        assertThatThrownBy(() -> oneOffer.offers(List.of(MILK), List.of(), "zag"))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void refusesMorePricesNearAPositionThanTheirOwnLimit() throws Exception {
        runAsWorker("update prices.store set lat = 45.8131, lon = 15.9772, pin_source = 'dgu' where id = 911;");
        var near = new PriceService.Near(45.8130, 15.9775, 5);

        assertThat(new PriceService(jdbc, 0, 1).offers(List.of(MILK), List.of(), null, near).items()).hasSize(1);
        assertThatThrownBy(() -> new PriceService(jdbc, 0, 0).offers(List.of(MILK), List.of(), null, near))
                .isInstanceOf(BadRequestException.class);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            /v1/offers/nearby | {"keys": ["3850000000001"], "chains": null, "lat": 45.8130, "lon": 15.9775, "radiusKm": 5}
            /v1/basket-plans  | {"items": [{"key": "3850000000001", "amount": 1}], "chains": null, "lat": 45.8130, "lon": 15.9775, "radiusKm": 5}
            """)
    void aFourthRequestNearAPositionWaitsForAFreePlace(String path, String request) throws Exception {
        var finish = new CountDownLatch(1);
        var holding = new CountDownLatch(3);

        try (var callers = Executors.newFixedThreadPool(4)) {
            for (int i = 0; i < 3; i++) {
                callers.submit(() -> slots.nearby.run(() -> {
                    holding.countDown();
                    return waitFor(finish);
                }));
            }
            assertThat(waitFor(holding)).isTrue();

            Future<Integer> fourth = callers.submit(() -> mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON)
                    .content(request)).andReturn().getResponse().getStatus());
            await().atMost(Duration.ofSeconds(5)).until(() -> slots.nearby.waiting() == 1);
            assertThat(fourth.isDone()).isFalse();

            finish.countDown();
            assertThat(fourth.get(5, TimeUnit.SECONDS)).isEqualTo(200);
        } finally {
            finish.countDown();
        }
    }

    private static boolean waitFor(CountDownLatch latch) {
        try {
            return latch.await(5, TimeUnit.SECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    @Test
    void nearbyOffersKeepOnlyPinnedStoresInsideTheRadius() throws Exception {
        runAsWorker("""
                update prices.store set lat = 45.8131, lon = 15.9772, pin_source = 'dgu' where id = 911;
                update prices.store set lat = 43.5081, lon = 16.4402, pin_source = 'dgu' where id = 912;
                update prices.store set lat = 45.7760, lon = 15.9570, pin_source = 'dgu' where id = 913;
                """);
        // From Ban Jelačić Square: Ilica 1 is a few hundred metres off, Avenija Dubrovnik about 4.4 km and Split 260 km.
        String near = """
                {"keys": ["%s"], "chains": null, "lat": 45.8130, "lon": 15.9775, "radiusKm": %s}
                """;

        JsonNode zagreb = body(mvc.perform(post("/v1/offers/nearby").contentType(MediaType.APPLICATION_JSON)
                .content(near.formatted(MILK, "5"))).andExpect(status().isOk()));
        ApiContract.assertMatches("OffersDto", zagreb);

        assertThat(zagreb.path("items")).extracting(item -> item.path("store").path("code").asString())
                .containsExactly("K1", "S1");
        JsonNode ilica = zagreb.path("items").get(0).path("store");
        assertThat(ilica.path("lat").asDouble()).isEqualTo(45.8131);
        assertThat(ilica.path("distanceKm").asDouble()).isBetween(0.0, 0.1);
        assertThat(zagreb.path("items").get(1).path("store").path("distanceKm").asDouble()).isBetween(4.0, 5.0);

        // Avenija Dubrovnik lies inside the 4.3 km box but outside the circle, about 4.4 km away.
        JsonNode closeIn = body(mvc.perform(post("/v1/offers/nearby").contentType(MediaType.APPLICATION_JSON)
                .content(near.formatted(MILK, "4.3"))).andExpect(status().isOk()));
        assertThat(closeIn.path("items")).hasSize(1);

        // A store without a pin is never near, however wide the radius.
        runAsWorker("update prices.store set lat = null, lon = null, pin_source = null where id = 913;");
        JsonNode wide = body(mvc.perform(post("/v1/offers/nearby").contentType(MediaType.APPLICATION_JSON)
                .content(near.formatted(MILK, "50"))).andExpect(status().isOk()));
        assertThat(wide.path("items")).extracting(item -> item.path("store").path("code").asString())
                .containsExactly("K1");

        // 4.996 km due north: inside the circle, at the very edge of the box, which must not cut it off.
        runAsWorker("update prices.store set lat = 45.85793, lon = 15.9775 where id = 912;");
        JsonNode edge = body(mvc.perform(post("/v1/offers/nearby").contentType(MediaType.APPLICATION_JSON)
                .content(near.formatted(MILK, "5"))).andExpect(status().isOk()));
        assertThat(edge.path("items")).extracting(item -> item.path("store").path("code").asString())
                .containsExactly("K1", "K2");

        // A request without a radius, with a position outside Croatia or with a null key never reaches the query.
        mvc.perform(post("/v1/offers/nearby").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"keys": [null], "chains": null, "lat": 45.8130, "lon": 15.9775, "radiusKm": 5}
                        """))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/v1/offers/nearby").contentType(MediaType.APPLICATION_JSON)
                .content(near.formatted(MILK, "null"))).andExpect(status().isBadRequest());
        mvc.perform(post("/v1/offers/nearby").contentType(MediaType.APPLICATION_JSON)
                .content(near.formatted(MILK, "5").replace("45.8130", "51.5"))).andExpect(status().isBadRequest());

        // The plain offers call has no position, so it reports the pin but no distance.
        JsonNode plain = body(mvc.perform(get("/v1/offers").param("keys", MILK).param("chains", "konzum"))
                .andExpect(status().isOk()));
        assertThat(plain.path("items").get(0).path("store").path("lat").asDouble()).isEqualTo(45.8131);
        assertThat(plain.path("items").get(0).path("store").path("distanceKm").isNull()).isTrue();
    }

    @Test
    void everyPriceComesFromThePriceGroups() throws Exception {
        // The old table goes away in a later step of #997, so nothing here may still read it.
        runAsWorker("delete from prices.current_price");

        JsonNode offers = body(mvc.perform(get("/v1/offers").param("keys", MILK)).andExpect(status().isOk()));
        assertThat(offers.path("items")).hasSize(3);

        JsonNode stores = body(mvc.perform(get("/v1/products/" + MILK + "/stores")).andExpect(status().isOk()));
        assertThat(stores.path("prices")).hasSize(3);

        JsonNode product = body(mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isOk()));
        assertThat(product.path("chains")).hasSize(2);
    }

    @Test
    void storesOfAChainThatAskTheSamePriceComeTogether() throws Exception {
        changeStorePrices("""
                insert into prices.store (id, chain_id, code, first_seen) overriding system value values
                    (914, 901, 'K3', '2026-01-01');
                insert into prices.current_price (chain_product_id, store_id, price_cents, special_cents, available, changed_on)
                values (932, 914, 139, 0, true, '2026-12-07');
                """);

        JsonNode milk = body(mvc.perform(get("/v1/products/0" + MILK + "/stores")).andExpect(status().isOk()));
        ApiContract.assertMatches("StoresByPriceDto", milk);

        assertThat(milk.path("canonicalKey").asString()).isEqualTo(MILK);
        assertThat(milk.path("prices")).hasSize(3);

        // K1 sells it under two codes, so the cheaper one counts.
        JsonNode cheapest = milk.path("prices").get(0);
        assertThat(cheapest.path("chain").asString()).isEqualTo("konzum");
        assertThat(cheapest.path("priceDate").asString()).isEqualTo("2026-12-07");
        assertThat(cheapest.path("regularPrice").path("amountCents").asLong()).isEqualTo(129);
        assertThat(cheapest.path("specialPrice").path("amountCents").asLong()).isEqualTo(99);
        assertThat(cheapest.path("stores")).extracting(JsonNode::asString).containsExactly("K1");

        JsonNode shared = milk.path("prices").get(1);
        assertThat(shared.path("specialPrice").isNull()).isTrue();
        assertThat(shared.path("stores")).extracting(JsonNode::asString).containsExactly("K2", "K3");

        assertThat(milk.path("prices").get(2).path("chain").asString()).isEqualTo("spar");
    }

    @Test
    void aProductNoStoreOffersNowHasNoStorePrices() throws Exception {
        JsonNode bag = body(mvc.perform(get("/v1/products/spar:999/stores")).andExpect(status().isOk()));

        assertThat(bag.path("prices")).isEmpty();
        mvc.perform(get("/v1/products/3850000000999/stores")).andExpect(status().isNotFound());
    }

    @Test
    void offersLeaveOutUnavailablePricesAndOtherChains() throws Exception {
        JsonNode spar = body(mvc.perform(get("/v1/offers").param("keys", MILK + ",spar:999").param("chains", "SPAR"))
                .andExpect(status().isOk()));

        assertThat(spar.path("items")).hasSize(1);
        assertThat(spar.path("items").get(0).path("chain").asString()).isEqualTo("spar");

        // The city is plain text: a LIKE wildcard matches no city.
        JsonNode wildcard = body(mvc.perform(get("/v1/offers").param("keys", MILK).param("city", "_"))
                .andExpect(status().isOk()));
        assertThat(wildcard.path("items")).isEmpty();

        mvc.perform(get("/v1/offers").param("keys", "3850000000999")).andExpect(status().isNotFound());
        mvc.perform(get("/v1/offers").param("keys", " , ")).andExpect(status().isBadRequest());
    }

    @Test
    void aFailedRefillNeverDatesOldPricesAsNew() throws Exception {
        runAsWorker("update prices.price_group_state set version = 'older'");
        mvc.perform(get("/v1/offers").param("keys", MILK)).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("error.price.updating"));
        mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isServiceUnavailable());
        mvc.perform(get("/v1/products/" + MILK + "/stores")).andExpect(status().isServiceUnavailable());
        markPriceGroupsCurrent();
        mvc.perform(get("/v1/offers").param("keys", MILK)).andExpect(status().isOk());
    }

    @Test
    void aProductCarriesEachChainOnceWithItsLowestHighestAndAverageCurrentPrice() throws Exception {
        JsonNode product = body(mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isOk()));
        ApiContract.assertMatches("PriceProductDto", product);

        assertThat(product.path("name").asString()).isEqualTo("Mlijeko trajno 2,8% 1l");
        assertThat(product.path("brand").asString()).isEqualTo("Dukat");
        assertThat(product.path("chains")).hasSize(2);

        // The first store's special of 99 beats its second code at 149. Only the other store contributes 139.
        JsonNode konzum = product.path("chains").get(0);
        assertThat(konzum.path("chain").asString()).isEqualTo("konzum");
        assertThat(konzum.path("code").asString()).isEqualTo("100");
        assertThat(konzum.path("minPrice").path("amountCents").asLong()).isEqualTo(99);
        assertThat(konzum.path("maxPrice").path("amountCents").asLong()).isEqualTo(139);
        assertThat(konzum.path("avgPrice").path("amountCents").asLong()).isEqualTo(119);
        assertThat(product.path("chains").get(1).path("chain").asString()).isEqualTo("spar");
    }

    @Test
    void productDetailUsesTheApprovedBrandOnlyWhenTheWorkerAppliedOne() throws Exception {
        runAsWorker("""
                insert into prices.search_product
                    (key, name, brand, chain_ids, stores, min_cents, folded_name, document, name_batch)
                values ('3850000000001', 'Trajno mlijeko', 'Dukat test', '{901,902}', 3, 99, 'trajno mlijeko', '', 'pilot');
                """);
        JsonNode product = body(mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isOk()));
        assertThat(product.path("name").asString()).isEqualTo("Trajno mlijeko");
        assertThat(product.path("brand").asString()).isEqualTo("Dukat test");

        runAsWorker("update prices.search_product set name_batch = null where key = '3850000000001'");
        assertThat(body(mvc.perform(get("/v1/products/" + MILK))).path("brand").asString()).isEqualTo("Dukat");
    }

    @Test
    void productDetailShowsNoBrandWhenItsLabelHidesIt() throws Exception {
        runAsWorker("""
                insert into prices.search_product
                    (key, name, brand, chain_ids, stores, min_cents, folded_name, document, brand_labelled)
                values ('3850000000001', 'Trajno mlijeko', null, '{901,902}', 3, 99, 'trajno mlijeko', '', true);
                """);

        JsonNode product = body(mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isOk()));
        assertThat(product.path("brand").isNull()).isTrue();
    }

    @Test
    void productDetailNeverFallsBackToALabelledBrand() throws Exception {
        runAsWorker("insert into catalogue.brand_label (brand) values ('#')");
        runAsWorker("update prices.chain_product set brand = '#' where id = 933");

        JsonNode product = body(mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isOk()));
        assertThat(product.path("brand").asString()).isEqualTo("Dukat");
    }

    @Test
    void aProductNoStoreOffersShowsNoLabelledBrand() throws Exception {
        changeStorePrices("""
                insert into catalogue.brand_label (brand) values ('DUKAT'), ('Dukat d.d.');
                delete from prices.current_price;
                """);

        JsonNode product = body(mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isOk()));
        assertThat(product.path("chains")).isEmpty();
        assertThat(product.path("brand").isNull()).isTrue();
    }

    @Test
    void aProductNoStoreOffersShowsTheBrandsNewName() throws Exception {
        changeStorePrices("""
                insert into catalogue.brand_label (brand, label) values ('DUKAT', 'DUKAT Nova'), ('Dukat d.d.', 'DUKAT Nova');
                delete from prices.current_price;
                """);

        JsonNode product = body(mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isOk()));
        assertThat(product.path("brand").asString()).isEqualTo("DUKAT Nova");
    }

    @Test
    void aProductNoStoreOffersKeepsTheBrandItsLabelChose() throws Exception {
        changeStorePrices("""
                insert into prices.search_product
                    (key, name, brand, chain_ids, stores, min_cents, folded_name, document, brand_labelled)
                values ('3850000000001', 'Trajno mlijeko', 'Dukat nova', '{901,902}', 3, 99, 'trajno mlijeko', '', true);
                delete from prices.current_price;
                """);

        JsonNode product = body(mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isOk()));
        assertThat(product.path("chains")).isEmpty();
        assertThat(product.path("brand").asString()).isEqualTo("Dukat nova");
    }

    @Test
    void leavesOutAChainWhosePricesAreGoneThoughItsNewestHistoryRowHoldsAPrice() throws Exception {
        // A chain whose file stops coming loses its current prices and writes no closing history row.
        changeStorePrices("delete from prices.current_price where chain_product_id = 933");

        JsonNode product = body(mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isOk()));
        assertThat(product.path("chains")).hasSize(1);
        assertThat(product.path("chains").get(0).path("chain").asString()).isEqualTo("konzum");
    }

    @Test
    void aCodeMovedToAnotherBarcodeKeepsItsPricesUntilTheImportClearsThemButNoLongerNamesTheChain() throws Exception {
        // Konzum's code 100 moved to a new barcode; the day's import has not committed yet.
        runAsWorker("update prices.chain_product set replaced_on = '2026-12-07' where id = 931");

        JsonNode product = body(mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isOk()));
        assertThat(product.path("chains")).hasSize(2);
        assertThat(product.path("chains").get(0).path("code").asString()).isEqualTo("101");

        JsonNode offers = body(mvc.perform(get("/v1/offers").param("keys", MILK).param("chains", "konzum"))
                .andExpect(status().isOk()));
        assertThat(offers.path("items")).hasSize(2);
    }

    @Test
    void aLinkedKeyAnswersWithEveryPriceOfItsProductUnderItsOwnKey() throws Exception {
        // Spar sold the milk under an older barcode, now linked to the main one.
        String older = "3850000000002";
        changeStorePrices("""
                insert into prices.product (id, key) overriding system value values (923, '3850000000002');
                insert into prices.chain_product (id, chain_id, code, product_id, barcode, name, first_seen)
                overriding system value values (935, 902, '201', 923, '3850000000002', 'Mlijeko 1 l', '2026-01-01');
                insert into prices.current_price (chain_product_id, store_id, price_cents, special_cents, available, changed_on)
                values (935, 913, 140, null, true, '2026-12-06');
                insert into catalogue.product_link (member_key, product_key, method, from_day)
                values ('3850000000002', '3850000000001', 'owner', '2026-12-12');
                """);
        recordPriceHistory();

        JsonNode product = body(mvc.perform(get("/v1/products/" + older)).andExpect(status().isOk()));
        ApiContract.assertMatches("PriceProductDto", product);
        assertThat(product.path("key").asString()).isEqualTo(older);
        assertThat(product.path("canonicalKey").asString()).isEqualTo(MILK);
        assertThat(product.path("chains").get(1).path("avgPrice").path("amountCents").asLong()).isEqualTo(135);
        assertThat(product.path("chains")).hasSize(2);

        JsonNode main = body(mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isOk()));
        assertThat(main.path("canonicalKey").asString()).isEqualTo(MILK);
        assertThat(main.path("chains")).hasSize(2);

        JsonNode offers = body(mvc.perform(get("/v1/offers").param("keys", older).param("chains", "spar"))
                .andExpect(status().isOk()));
        assertThat(offers.path("items")).hasSize(1);
        assertThat(offers.path("items").get(0).path("regularPrice").path("amountCents").asLong()).isEqualTo(135);
        assertThat(offers.path("items").get(0).path("productKey").asString()).isEqualTo(older);
        assertThat(offers.path("items").get(0).path("canonicalKey").asString()).isEqualTo(MILK);

        // A newer row pointing the key at itself ends the link.
        runAsWorker("""
                insert into catalogue.product_link (member_key, product_key, method, from_day)
                values ('3850000000002', '3850000000002', 'owner', '2026-12-13');
                """);

        JsonNode apart = body(mvc.perform(get("/v1/products/" + older)).andExpect(status().isOk()));
        assertThat(apart.path("canonicalKey").asString()).isEqualTo(older);
        assertThat(apart.path("chains")).hasSize(1);
    }

    @Test
    void beforeTheFirstImportEveryReadAnswersUnavailableSoTheAppKeepsCijeneDev() throws Exception {
        runAsWorker("delete from prices.archive_version");

        mvc.perform(get("/v1/offers").param("keys", MILK)).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("error.price.notImported"));
        mvc.perform(get("/v1/products/" + MILK)).andExpect(status().isServiceUnavailable());
        mvc.perform(get("/v1/stores")).andExpect(status().isServiceUnavailable());
    }

    @Test
    void storesListEveryStoreWithItsPinAndPhone() throws Exception {
        runAsWorker("""
                update prices.store set lat = 45.81, lon = 15.97, pin_source = 'dgu', pin_precision = 'building',
                    pin_address = 'Ilica 1', phone = '+38512345678'
                where id = 911;
                """);

        JsonNode directory = body(mvc.perform(get("/v1/stores")).andExpect(status().isOk()));
        ApiContract.assertMatches("StoreDirectoryDto", directory);

        assertThat(directory.path("stores")).hasSize(3);
        JsonNode pinned = directory.path("stores").get(0);
        assertThat(pinned.path("chain").asString()).isEqualTo("konzum");
        assertThat(pinned.path("code").asString()).isEqualTo("K1");
        assertThat(pinned.path("lat").asDouble()).isEqualTo(45.81);
        assertThat(pinned.path("locationSource").asString()).isEqualTo("dgu");
        assertThat(pinned.path("phone").asString()).isEqualTo("+38512345678");
        JsonNode unpinned = directory.path("stores").get(2);
        assertThat(unpinned.path("lat").isNull()).isTrue();
        assertThat(unpinned.path("locationSource").isNull()).isTrue();
        assertThat(directory.path("meta").path("version").asString()).isEqualTo("2026-12-07|2026-12-07T14:07:32Z");
        assertThat(directory.path("dguDate").isNull()).isTrue();

        runAsWorker("insert into prices.store_source (source, data_date, read_at) values ('dgu', '2026-12-13', now())");

        try {
            JsonNode dated = body(mvc.perform(get("/v1/stores")).andExpect(status().isOk()));
            assertThat(dated.path("dguDate").asString()).isEqualTo("2026-12-13");
        } finally {
            runAsWorker("delete from prices.store_source");
        }
    }

    @Test
    void storeHoursListEveryRowAndAreCompleteOnlyOnceAWeeklyCrawlFinished() throws Exception {
        runAsWorker("""
                insert into prices.store_hours (chain_code, store_code, weekly, sundays, source, check_url, verified_at) values
                    ('konzum', 'K1', '[[{"opens":"07:00","closes":"21:00"}],[],null,[],[],[],[]]', 'dated', 'chain',
                     'https://trgovine.konzum.hr/k1', '2026-12-10T08:00:00Z');
                insert into prices.store_hours_overlay (chain_code, store_code, date, ranges, source, verified_at) values
                    ('konzum', '', '2026-12-20', '[{"opens":"08:00","closes":"13:00"}]', 'chain', '2026-12-17T08:00:00Z');
                insert into prices.store_hours_job (job, started_at, finished_at, last_error) values
                    ('template', now(), null, null);
                """);

        try {
            JsonNode hours = body(mvc.perform(get("/v1/store-hours")).andExpect(status().isOk()));
            ApiContract.assertMatches("StoreHoursRowsDto", hours);

            JsonNode store = hours.path("stores").get(0);
            assertThat(store.path("chain").asString()).isEqualTo("konzum");
            assertThat(store.path("weekly").get(0).get(0).path("opens").asString()).isEqualTo("07:00");
            assertThat(store.path("weekly").get(2).isNull()).isTrue();
            assertThat(store.path("verifiedAt").asString()).isEqualTo("2026-12-10T08:00:00Z");
            assertThat(hours.path("overlays").get(0).path("date").asString()).isEqualTo("2026-12-20");
            assertThat(hours.path("overlays").get(0).path("code").asString()).isEmpty();
            assertThat(hours.path("complete").asBoolean()).isFalse();

            runAsWorker("update prices.store_hours_job set finished_at = now()");

            JsonNode finished = body(mvc.perform(get("/v1/store-hours")).andExpect(status().isOk()));
            assertThat(finished.path("complete").asBoolean()).isTrue();
        } finally {
            runAsWorker("delete from prices.store_hours; delete from prices.store_hours_overlay; delete from prices.store_hours_job;");
        }
    }

    @Test
    void storeHoursAnswerAsTheWorkerWroteThemWhileTheyAreCurrent() throws Exception {
        mvc.perform(get("/v1/store-hours/compact")).andExpect(status().isServiceUnavailable());

        runAsWorker("insert into prices.store_hours_compact (body, complete, built_at) values ('{\"stores\":{}}', true, now())");

        try {
            mvc.perform(get("/v1/store-hours/compact")).andExpect(status().isOk())
                    .andExpect(content().contentType(MediaType.APPLICATION_JSON))
                    .andExpect(content().string("{\"stores\":{}}"))
                    .andExpect(header().string("Cache-Control", "max-age=3600, public"));

            runAsWorker("update prices.store_hours_compact set complete = false");
            mvc.perform(get("/v1/store-hours/compact")).andExpect(header().string("Cache-Control", "no-store"));

            runAsWorker("update prices.store_hours_compact set built_at = now() - interval '3 days'");
            mvc.perform(get("/v1/store-hours/compact")).andExpect(status().isServiceUnavailable());
        } finally {
            runAsWorker("delete from prices.store_hours_compact");
        }
    }

    @Test
    void aNamedProductNoStoreOffersNowAnswersWithoutChains() throws Exception {
        JsonNode product = body(mvc.perform(get("/v1/products/spar:999")).andExpect(status().isOk()));
        ApiContract.assertMatches("PriceProductDto", product);

        assertThat(product.path("key").asString()).isEqualTo("spar:999");
        assertThat(product.path("name").asString()).isEqualTo("Vrećica");
        assertThat(product.path("brand").isNull()).isTrue();
        assertThat(product.path("chains")).isEmpty();

        // A longer name on a code that moved to another barcode does not win over the current code's.
        runAsWorker("""
                insert into prices.chain_product (id, chain_id, code, product_id, name, first_seen, replaced_on)
                overriding system value values (935, 901, '998', 922, 'Stara vrećica za kupnju', '2026-01-01', '2026-12-01')
                """);
        assertThat(body(mvc.perform(get("/v1/products/spar:999"))).path("name").asString()).isEqualTo("Vrećica");

        runAsWorker("update prices.chain_product set name = null where id = 934");
        assertThat(body(mvc.perform(get("/v1/products/spar:999"))).path("name").asString()).isEqualTo("Stara vrećica za kupnju");

        runAsWorker("update prices.chain_product set name = null where id = 935");
        mvc.perform(get("/v1/products/spar:999")).andExpect(status().isNotFound());
    }

    @Test
    void manyProductsAnswerInOneRequestAsEachWouldAlone() throws Exception {
        String older = "3850000000002";
        runAsWorker("""
                insert into catalogue.product_link (member_key, product_key, method, from_day)
                values ('3850000000002', '3850000000001', 'owner', '2026-12-12');
                """);
        List<String> keys = List.of(MILK, older, "spar:999", "3850000000999", "0" + MILK);

        JsonNode products = body(mvc.perform(get("/v1/products").param("keys", String.join(",", keys)))
                .andExpect(status().isOk()).andExpect(header().string("CDN-Cache-Control", "no-store")));
        ApiContract.assertMatches("ProductsDto", products);

        assertThat(products.path("items")).hasSize(keys.size());

        for (int i = 0; i < keys.size(); i++) {
            JsonNode item = products.path("items").get(i);
            assertThat(item.path("askedKey").asString()).isEqualTo(keys.get(i));

            if (keys.get(i).equals("3850000000999")) {
                assertThat(item.path("product").isNull()).isTrue();
                continue;
            }

            JsonNode alone = body(mvc.perform(get("/v1/products/" + keys.get(i))).andExpect(status().isOk()));
            assertThat(item.path("product")).isEqualTo(alone);
        }
    }

    @Test
    void refusesNoProductsAndMoreThanAHundredInOneRequest() throws Exception {
        mvc.perform(get("/v1/products").param("keys", " , ")).andExpect(status().isBadRequest());
        mvc.perform(get("/v1/products").param("keys", String.join(",", Collections.nCopies(101, MILK))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void aProductWithoutPricesInTheAskedChainsIsNotFound() throws Exception {
        mvc.perform(get("/v1/products/" + MILK).param("chains", "lidl")).andExpect(status().isNotFound());
        mvc.perform(get("/v1/products/spar:999").param("chains", "spar")).andExpect(status().isNotFound());
        mvc.perform(get("/v1/products/3850000000999")).andExpect(status().isNotFound());
    }
}
