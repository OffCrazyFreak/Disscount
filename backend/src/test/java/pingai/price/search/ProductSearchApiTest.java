package pingai.price.search;

import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;

import pingai.support.ApiContract;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import static pingai.support.MigratedPostgres.Database.recordPriceHistory;
import static pingai.support.MigratedPostgres.Database.changeStorePrices;
import static pingai.support.MigratedPostgres.Database.markPriceGroupsCurrent;
import static pingai.support.MigratedPostgres.Database.runAsWorker;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// The worker writes the search table after an import; here the rows go in as the worker would leave them.
@MigratedPostgres
class ProductSearchApiTest extends FullStackTest {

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
                insert into prices.product (id, key) overriding system value values
                    (921, '3850000000001'), (922, '3850000000002'), (923, '3850000000003'), (924, '3850000000004');
                insert into prices.chain_product (id, chain_id, code, product_id, barcode, name, first_seen)
                overriding system value values
                    (931, 901, '1', 921, '3850000000001', 'MLIJEKO TRAJNO 2,8% 1L', '2026-01-01'),
                    (932, 902, '2', 921, '3850000000001', 'Mlijeko trajno 1 l', '2026-01-01'),
                    (933, 901, '3', 922, '3850000000002', 'VRČ ZA MLIJEKO STAKLENI', '2026-01-01'),
                    (934, 901, '4', 923, '3850000000003', 'ČOKOLADNO MLIJEKO 0,5L', '2026-01-01'),
                    (935, 901, '5', 924, '3850000000004', 'MLIJEKO SVJEŽE 0,5L', '2026-01-01');
                insert into prices.current_price (chain_product_id, store_id, price_cents, special_cents, available, changed_on)
                values (931, 911, 129, null, true, '2026-12-07'), (932, 912, 135, null, true, '2026-12-07'),
                       (933, 911, 899, null, true, '2026-12-07'), (934, 911, 99, null, true, '2026-12-07'),
                       (935, 911, 89, null, true, '2026-12-07');
                insert into catalogue.aisle (id, position, name_hr, name_en, taxonomy_version) values
                    ('dairy', 0, 'Mliječni proizvodi', 'Dairy', '2'), ('kitchen', 1, 'Kuhinja', 'Kitchen', '2');
                insert into catalogue.product_type (id, aisle_id, position, name_hr, name_en, terms_hr, taxonomy_version) values
                    ('milk', 'dairy', 0, 'Mlijeko', 'Milk', '{mlijeko}', '2'),
                    ('flavoured-milk', 'dairy', 1, 'Mliječni napitci', 'Flavoured milk', '{}', '2'),
                    ('jugs', 'kitchen', 0, 'Vrčevi', 'Jugs', '{vrc}', '2');
                insert into prices.search_product
                    (key, name, brand, type_id, aisle_id, type_sure, chain_ids, stores, min_cents, folded_name, document,
                     size_amount, size_unit, min_unit_cents) values
                    ('3850000000001', 'Mlijeko trajno 2,8% 1L', null, 'milk', 'dairy', true, '{901,902}', 2, 129,
                     'mlijeko trajno 2 8 1l', to_tsvector('prices.hr', 'mlijeko trajno 2 8 1l mlijeko trajno 1 l mlijeko'),
                     1, 'l', 129),
                    ('3850000000002', 'VRČ ZA MLIJEKO STAKLENI', null, 'jugs', 'kitchen', false, '{901}', 1, 899,
                     'vrc za mlijeko stakleni', to_tsvector('prices.hr', 'vrc za mlijeko stakleni vrcevi'), null, null, null),
                    ('3850000000003', 'ČOKOLADNO MLIJEKO 0,5L', null, 'flavoured-milk', 'dairy', true, '{901}', 1, 99,
                     'cokoladno mlijeko 0 5l', to_tsvector('prices.hr', 'cokoladno mlijeko 0 5l mlijecni napitci'),
                     0.5, 'l', 198),
                    ('3850000000004', 'MLIJEKO SVJEŽE 0,5L', null, 'milk', 'dairy', true, '{901}', 1, 89,
                     'mlijeko svjeze 0 5l', to_tsvector('prices.hr', 'mlijeko svjeze 0 5l mlijeko'), 1, 'l', 89);
                insert into prices.search_word (word, products) values
                    ('mlijeko', 3), ('trajno', 1), ('vrc', 1), ('cokoladno', 1), ('stakleni', 1);
                """);
        recordPriceHistory();
        markPriceGroupsCurrent();
    }

    @AfterEach
    void removeTheImport() throws SQLException {
        changeStorePrices("""
                delete from catalogue.product_link; delete from prices.search_product; delete from prices.search_state; delete from prices.search_word; delete from prices.search_variant; delete from prices.search_hit; delete from catalogue.product_type;
                delete from catalogue.aisle; delete from prices.chain_price_history; delete from prices.current_price; delete from prices.chain_product;
                delete from prices.product; delete from prices.store; delete from prices.chain_day;
                delete from prices.price_group_state; delete from prices.archive_version; delete from prices.chain;
                """);
    }

    private List<String> keys(JsonNode result) {
        List<String> keys = new ArrayList<>();

        for (JsonNode hit : result.path("items")) keys.add(hit.path("key").asString());

        return keys;
    }

    @Test
    void putsTheProductTypeTheQueryNamesBeforeAnAccessoryWithTheSameWord() throws Exception {
        JsonNode result = body(mvc.perform(get("/v1/search").param("q", "MLIJEKO")).andExpect(status().isOk()));
        ApiContract.assertMatches("SearchResultDto", result);

        // All three start with or contain the word; milk is the type "mlijeko" names, then the most chains.
        assertThat(keys(result)).containsExactly("3850000000001", "3850000000004", "3850000000003", "3850000000002");
        assertThat(result.path("total").asLong()).isEqualTo(4);
        assertThat(result.path("items").get(0).path("typeId").asString()).isEqualTo("milk");
        // The jug's type is an unsure guess, so it names no type or aisle, as on the category pages.
        assertThat(result.path("items").get(3).path("typeId").isNull()).isTrue();
        assertThat(result.path("items").get(3).path("aisleId").isNull()).isTrue();
        assertThat(result.path("items").get(0).path("chains")).hasSize(2);
    }

    @Test
    void keepsNoLeadForANameThatOnlyStartsWithTheWordOfAnotherType() throws Exception {
        runAsWorker("""
                insert into catalogue.product_type (id, aisle_id, position, name_hr, name_en, terms_hr, taxonomy_version) values
                    ('chicken', 'dairy', 5, 'Piletina', 'Chicken', '{piletina}', '2'),
                    ('dog-food', 'kitchen', 5, 'Hrana za pse', 'Dog food', '{}', '2'),
                    ('chicken-tins', 'kitchen', 6, 'Konzerve', 'Tins', '{piletina konzerva}', '2');
                insert into prices.search_product
                    (key, name, type_id, aisle_id, type_sure, chain_ids, stores, min_cents, folded_name, document)
                values
                    ('3850000000011', 'Piletina i povrće', 'dog-food', 'kitchen', true, '{901,902}', 9, 99,
                     'piletina i povrce', to_tsvector('prices.hr', 'piletina i povrce hrana za pse')),
                    ('3850000000012', 'Pileća prsa', 'chicken', 'dairy', true, '{901}', 1, 599,
                     'pileca prsa', to_tsvector('prices.hr', 'pileca prsa piletina')),
                    ('3850000000013', 'Piletina u limenci', 'chicken-tins', 'kitchen', true, '{901}', 1, 299,
                     'piletina u limenci', to_tsvector('prices.hr', 'piletina u limenci konzerve')),
                    ('3850000000014', 'Piletina', 'dog-food', 'kitchen', true, '{901}', 1, 199,
                     'piletina', to_tsvector('prices.hr', 'piletina hrana za pse')),
                    ('3850000000015', 'Piletina', 'dog-food', 'kitchen', false, '{901}', 1, 199,
                     'piletina', to_tsvector('prices.hr', 'piletina hrana'));
                insert into prices.search_word (word, products) values ('piletina', 3);
                delete from prices.search_state;
                insert into prices.search_state values (clock_timestamp());
                """);

        JsonNode chicken = body(mvc.perform(get("/v1/search").param("q", "piletina")).andExpect(status().isOk()));

        // The tins keep theirs, because that type's own words name chicken too.
        assertThat(keys(chicken)).containsExactly("3850000000013", "3850000000015", "3850000000012",
                "3850000000011", "3850000000014");

        JsonNode dogFood = body(mvc.perform(get("/v1/search").param("q", "piletina i povrće")).andExpect(status().isOk()));
        assertThat(keys(dogFood)).first().isEqualTo("3850000000011");
    }

    @Test
    void putsABrandsProductsBeforeOtherThingsOfThatName() throws Exception {
        runAsWorker("""
                insert into prices.search_product
                    (key, name, brand, chain_ids, stores, min_cents, folded_name, document)
                select '38600000000' || n, 'Majoneza ' || n, 'ZVIJEZDA', '{901}', 20 - n, 199, 'majoneza ' || n,
                       to_tsvector('prices.hr', 'majoneza zvijezda ' || n)
                from generate_series(10, 19) n;
                insert into prices.search_product
                    (key, name, brand, chain_ids, stores, min_cents, folded_name, document)
                values ('3850000000021', 'Zvijezda za bor', null, '{901,902}', 9, 499, 'zvijezda za bor',
                        to_tsvector('prices.hr', 'zvijezda za bor')),
                       ('3850000000022', 'Zvijezda pliš', 'Zvijezda.', '{901}', 9, 499, 'zvijezda plis',
                        to_tsvector('prices.hr', 'zvijezda plis')),
                       ('3850000000023', 'Zvijezda ulje', 'Zvijezda', '{901,902}', 2, 199, 'zvijezda ulje',
                        to_tsvector('prices.hr', 'zvijezda ulje'));
                insert into prices.search_word (word, products) values ('zvijezda', 13);
                delete from prices.search_state;
                insert into prices.search_state values (clock_timestamp());
                """);

        JsonNode brand = body(mvc.perform(get("/v1/search").param("q", "zvijezda")).andExpect(status().isOk()));

        // The plush star sits in one chain, so it starts with the brand but does not lead for it.
        assertThat(keys(brand)).startsWith("3850000000023", "3860000000010").contains("3850000000022");
        assertThat(keys(brand)).last().isEqualTo("3850000000021");
    }

    @Test
    void putsASpecialVariantBelowThePlainProductUnlessTheQueryAsksForIt() throws Exception {
        runAsWorker("""
                insert into prices.search_product
                    (key, name, brand, type_id, aisle_id, variants, chain_ids, stores, min_cents, folded_name, document)
                values
                    ('3850000000005', 'MLIJEKO BEZ LAKTOZE 1L', null, 'milk', 'dairy', '{bez laktoz}', '{901,902}', 9, 159,
                     'mlijeko bez laktoze 1l', to_tsvector('prices.hr', 'mlijeko bez laktoze 1l mlijeko'));
                insert into prices.search_variant values ('bez laktoz');
                delete from prices.search_state;
                insert into prices.search_state values (clock_timestamp());
                """);

        // Sold in more stores than either plain milk, yet below both, since "mlijeko" does not ask for lactose-free.
        JsonNode plain = body(mvc.perform(get("/v1/search").param("q", "mlijeko")).andExpect(status().isOk()));
        assertThat(keys(plain)).startsWith("3850000000001", "3850000000004", "3850000000005");

        JsonNode asked = body(mvc.perform(get("/v1/search").param("q", "mlijeko bez laktoze")).andExpect(status().isOk()));
        assertThat(keys(asked)).first().isEqualTo("3850000000005");
    }

    @Test
    void keepsExplicitRequirementsInEverySortAndFacet() throws Exception {
        runAsWorker("""
                insert into prices.search_variant values ('@claims-v1');
                insert into prices.search_product
                    (key, name, aisle_id, variants, chain_ids, stores, min_cents, folded_name, document)
                values
                    ('beer1', 'Pivo bez alkohola', 'dairy', '{"bez alkohol"}', '{901}', 1, 150,
                     'pivo bez alkohola', to_tsvector('prices.hr', 'pivo bez alkohola')),
                    ('disputed', 'Pivo bez alkohola', 'kitchen', '{}', '{901}', 1, 150,
                     'pivo bez alkohola', to_tsvector('prices.hr', 'pivo bez alkohola')),
                    ('beer2', 'Pivo bez povratne naknade', 'kitchen', '{}', '{901,902}', 8, 90,
                     'pivo bez povratne naknade', to_tsvector('prices.hr', 'pivo bez povratne naknade 5 alkohola'));
                """);
        for (String sort : List.of("best", "price_asc", "name", "unit_price")) {
            JsonNode hits = body(mvc.perform(get("/v1/search").param("q", "pivo bez alkohola").param("sort", sort))
                    .andExpect(status().isOk()));
            assertThat(keys(hits)).containsExactly("beer1");
            assertThat(hits.path("total").asLong()).isOne();
        }
        JsonNode facets = body(mvc.perform(get("/v1/search/facets").param("q", "pivo bez alkohola"))
                .andExpect(status().isOk()));
        assertThat(facets.path("aisles")).hasSize(1);
        JsonNode none = body(mvc.perform(get("/v1/search").param("q", "pivo bez alkohola").param("chains", "spar"))
                .andExpect(status().isOk()));
        assertThat(keys(none)).isEmpty();
    }

    @Test
    void requiresAnExplicitTitleWhileTheOldIndexIsStillServing() throws Exception {
        runAsWorker("""
                insert into prices.search_product
                    (key, name, variants, chain_ids, stores, min_cents, folded_name, document)
                values ('bread1', 'Kruh bez glutena', '{bez glu}', '{901}', 1, 150,
                        'kruh bez glutena', to_tsvector('prices.hr', 'kruh bez glutena')),
                       ('bread2', 'Kruh s glutenom', '{glute}', '{901}', 5, 120,
                        'kruh s glutenom', to_tsvector('prices.hr', 'kruh s glutenom'));
                """);
        JsonNode hits = body(mvc.perform(get("/v1/search").param("q", "kruh bez glutena")).andExpect(status().isOk()));
        assertThat(keys(hits)).containsExactly("bread1");
    }

    @Test
    void keepsRetailerWordsAndDistinguishesPackageSizesFromOtherNumbers() throws Exception {
        runAsWorker("""
                insert into prices.search_product (key, name, chain_ids, stores, min_cents, folded_name, document)
                select id, title, '{901}', 1, 150, lower(title), to_tsvector('prices.hr', lower(title))
                from (values ('regional', 'Paradajz 1 kg'), ('standard', 'Rajcica 1 kg'),
                             ('scale', 'VAGA KUHINJSKA 5KG'), ('small', 'Vaga kuhinjska 3 kg'),
                             ('pot', 'Lonac 5l'), ('large', 'Lonac 15 l'),
                             ('size3', 'PEL KUPANJE PAMPERS 3 6-11kg 12/1'),
                             ('size2', 'PAMPERS 2 3-6kg 3/1')) as listing(id, title);
                """);
        JsonNode tomatoes = body(mvc.perform(get("/v1/search").param("q", "paradajz")).andExpect(status().isOk()));
        assertThat(keys(tomatoes)).containsExactlyInAnyOrder("regional", "standard");
        for (var entry : java.util.Map.of("pampers 3", "size3", "vaga kuhinjska 5kg", "scale", "lonac 5l", "pot").entrySet()) {
            JsonNode hits = body(mvc.perform(get("/v1/search").param("q", entry.getKey())).andExpect(status().isOk()));
            assertThat(keys(hits)).containsExactly(entry.getValue());
        }
    }

    @Test
    void ignoresOldSugarFreeTagsWhenTheTitleOnlySaysNoAddedSugar() throws Exception {
        runAsWorker("""
                insert into prices.search_product (key, name, variants, chain_ids, stores, min_cents, folded_name, document)
                select id, title, '{"bez secer"}', '{901}', 1, 150, lower(title), to_tsvector('prices.hr', lower(title))
                from (values ('free', 'Cokolada bez secera'), ('added', 'Cokolada bez dodanog secera'),
                             ('english', 'Cokolada no sugar 80 g added mix nuts')) as listing(id, title);
                """);
        JsonNode hits = body(mvc.perform(get("/v1/search").param("q", "čokolada bez šećera")).andExpect(status().isOk()));
        assertThat(keys(hits)).containsExactly("free");
    }

    @Test
    void distinguishesDiaperSizesFromTheLowerEndOfAWeightRange() throws Exception {
        runAsWorker("""
                insert into prices.search_product (key, name, chain_ids, stores, min_cents, folded_name, document)
                select id, title, '{901}', 1, 150, regexp_replace(lower(title), '[^a-z0-9]+', ' ', 'g'),
                       to_tsvector('prices.hr', lower(title))
                from (values ('three', 'Pelene double care 3 midi 4-9 kg 66 kom'),
                             ('unicode', 'Pelene 3 midi 4\u20139 kg'),
                             ('spaced', 'Beauty baby pelene VEL.4 + maxi+ 38KOM'),
                             ('four', 'Pelene Maxi 4 8-14 kg'), ('plus', 'Pelene Maxi 4+ 9-15 kg')) as listing(id, title);
                """);
        var larger = List.of("plus", "spaced");
        var expected = java.util.Map.of("3", List.of("three", "unicode"), "4", List.of("four"), "4+", larger, "4 +", larger);
        for (var entry : expected.entrySet()) {
            JsonNode hits = body(mvc.perform(get("/v1/search").param("q", "pelene veličina " + entry.getKey()))
                    .andExpect(status().isOk()));
            assertThat(keys(hits)).containsExactlyInAnyOrderElementsOf(entry.getValue());
        }
    }

    @Test
    void doesNotUseTheSharedSauceCategoryAsProofOfMustard() throws Exception {
        runAsWorker("""
                insert into prices.search_variant values ('@claims-v1');
                insert into prices.search_product
                    (key, name, type_id, variants, chain_ids, stores, min_cents, folded_name, document)
                select id, title, 'mayonnaise-ketchup-mustard', '{"bez dodanog secer"}', '{901}', 1, 150,
                       lower(title), to_tsvector('prices.hr', lower(title) || ' majoneza kecap i senf senfa')
                from (values ('mustard', 'Senf bez dodanog secera'), ('tomato', 'Ketchup bez dodanog secera'),
                             ('mayo', 'Majoneza bez dodanog secera'))
                     as listing(id, title);
                """);
        runAsWorker("""
                insert into prices.search_product
                    (key, name, type_id, variants, chain_ids, stores, min_cents, folded_name, document)
                values ('linked', 'Maille Moutarde de Dijon', 'mayonnaise-ketchup-mustard', '{@sauce:senf}',
                        '{901,902}', 2, 150, 'maille moutarde de dijon',
                        to_tsvector('prices.hr', 'maille moutarde de dijon maille dijon senf majoneza kecap i senf'));
                """);
        runAsWorker("""
                insert into prices.search_product (key, name, chain_ids, stores, min_cents, folded_name, document)
                values ('french', 'Amora moutarde fine', '{901}', 1, 150, 'amora moutarde fine',
                        to_tsvector('prices.hr', 'amora moutarde fine'));
                """);
        JsonNode plain = body(mvc.perform(get("/v1/search").param("q", "senf")).andExpect(status().isOk()));
        assertThat(keys(plain)).containsExactlyInAnyOrder("mustard", "linked");
        for (String query : List.of("senf bez dodanog šećera", "senfa bez dodanog šećera")) {
            JsonNode hits = body(mvc.perform(get("/v1/search").param("q", query)).andExpect(status().isOk()));
            assertThat(keys(hits)).containsExactly("mustard");
        }
        JsonNode french = body(mvc.perform(get("/v1/search").param("q", "moutarde")).andExpect(status().isOk()));
        assertThat(keys(french)).containsExactlyInAnyOrder("mustard", "linked", "french");
        JsonNode dijon = body(mvc.perform(get("/v1/search").param("q", "senf dijon")).andExpect(status().isOk()));
        assertThat(keys(dijon)).containsExactly("linked", "mustard");
        JsonNode either = body(mvc.perform(get("/v1/search").param("q", "senf ili kečap")).andExpect(status().isOk()));
        assertThat(keys(either)).contains("tomato", "mustard");
        JsonNode mayo = body(mvc.perform(get("/v1/search").param("q", "senf ili majonez")).andExpect(status().isOk()));
        assertThat(keys(mayo)).contains("mayo", "mustard");
    }

    @Test
    void showsOtherMustardsWhenOnlyOtherSaucesFillTheFullMatches() throws Exception {
        runAsWorker("""
                insert into prices.search_variant values ('@claims-v1');
                insert into prices.search_product
                    (key, name, type_id, variants, chain_ids, stores, min_cents, folded_name, document)
                select id, title, 'mayonnaise-ketchup-mustard', '{}', '{901}', 1, 150,
                       lower(title), to_tsvector('prices.hr', lower(title) || ' majoneza kecap i senf')
                from (select 'ketchup' || n as id, 'Ketchup ljuti ' || n as title from generate_series(1, 24) n
                      union all values ('hot', 'Senf ljuti'), ('mild', 'Senf blagi')) as listing;
                """);
        JsonNode hits = body(mvc.perform(get("/v1/search").param("q", "senf ljuti")).andExpect(status().isOk()));
        assertThat(keys(hits)).containsExactly("hot", "mild");
    }

    @Test
    void usesTheDeclaredSizeEvenWhenTheTitleIsIncomplete() throws Exception {
        for (String query : List.of("mlijeko 0,5 l", "mlijeko 0 5 l", "mlijeko 500ml")) {
            JsonNode hits = body(mvc.perform(get("/v1/search").param("q", query)).andExpect(status().isOk()));
            assertThat(keys(hits)).containsExactly("3850000000003");
        }
    }

    @Test
    void ranksUnlabelledGooseBeforePetFoodUnlessPetsAreRequested() throws Exception {
        runAsWorker("""
                insert into catalogue.aisle (id, position, name_hr, name_en, taxonomy_version) values
                    ('meat-poultry', 2, 'Meso', 'Meat', '2'), ('pets', 3, 'Ljubimci', 'Pets', '2');
                insert into catalogue.product_type (id, aisle_id, position, name_hr, name_en, terms_hr, taxonomy_version)
                    values ('lamb-game', 'meat-poultry', 1, 'Divljač', 'Game', '{guska}', '2');
                insert into prices.search_product
                    (key, name, aisle_id, type_sure, chain_ids, stores, min_cents, folded_name, document)
                values ('bird', 'Mlada guska', null, false, '{901}', 1, 990, 'mlada guska',
                        to_tsvector('prices.hr', 'mlada guska')),
                       ('pet', 'Guska za pse', 'pets', true, '{901,902}', 8, 90, 'guska za pse',
                        to_tsvector('prices.hr', 'guska za pse'));
                delete from prices.search_state;
                insert into prices.search_state values (clock_timestamp());
                """);
        JsonNode food = body(mvc.perform(get("/v1/search").param("q", "guska")).andExpect(status().isOk()));
        assertThat(keys(food)).startsWith("bird");
        JsonNode pet = body(mvc.perform(get("/v1/search").param("q", "guska za pse")).andExpect(status().isOk()));
        assertThat(keys(pet)).startsWith("pet");

        runAsWorker("""
                update prices.search_product set name = 'Guska Junior', folded_name = 'guska junior',
                    document = to_tsvector('prices.hr', 'guska junior') where key = 'pet';
                """);
        JsonNode exact = body(mvc.perform(get("/v1/search").param("q", "guska junior")).andExpect(status().isOk()));
        assertThat(keys(exact)).startsWith("pet");

        runAsWorker("""
                update prices.search_product set size_amount = 0.5, size_unit = 'kg',
                    document = to_tsvector('prices.hr', 'guska junior 500 g') where key in ('pet', 'bird');
                update prices.search_product set name = 'Guska Junior 500 g', folded_name = 'guska junior 500 g'
                    where key = 'pet';
                """);
        JsonNode pack = body(mvc.perform(get("/v1/search").param("q", "Guska Junior 500 g")).andExpect(status().isOk()));
        assertThat(keys(pack)).startsWith("pet", "bird");
    }

    @Test
    void fixesATypoAndSortsByPriceInsideTheTiers() throws Exception {
        JsonNode cheapest = body(mvc.perform(get("/v1/search").param("q", "mlieko").param("sort", "price_asc"))
                .andExpect(status().isOk()));

        // The cheaper fresh milk, in one chain, comes before the milk sold in two; both are milk, so both lead.
        assertThat(keys(cheapest)).containsExactly("3850000000004", "3850000000001", "3850000000003", "3850000000002");

        JsonNode exact = body(mvc.perform(get("/v1/search").param("q", "vrč za mlijeko stakleni")).andExpect(status().isOk()));
        assertThat(keys(exact)).first().isEqualTo("3850000000002");
    }

    @Test
    void sortsBySelectedShelfPricesBeforePaging() throws Exception {
        changeStorePrices("""
                update prices.store set city = 'Split' where id = 911;
                update prices.store set city = 'Zagreb' where id = 912;
                update prices.current_price set price_cents = 189 where chain_product_id = 931;
                update prices.current_price set price_cents = 65 where chain_product_id = 932;
                update prices.search_product set min_cents = 65, min_unit_cents = 65 where key = '3850000000001';
                """);
        markPriceGroupsCurrent();
        for (String sort : List.of("price_asc", "unit_price")) {
            JsonNode national = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("sort", sort)
                    .param("size", "1")).andExpect(status().isOk()));
            assertThat(keys(national)).containsExactly("3850000000001");
            for (String filter : List.of("chains", "city")) {
                JsonNode local = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("sort", sort)
                        .param(filter, filter.equals("chains") ? "konzum" : "Split").param("size", "1"))
                        .andExpect(status().isOk()));
                assertThat(keys(local)).containsExactly("3850000000004");
            }
        }
        JsonNode city = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("city", "Zagreb")
                .param("sort", "price_desc")).andExpect(status().isOk()));
        assertThat(city.path("total").asLong()).isEqualTo(1);
        assertThat(keys(city)).containsExactly("3850000000001");
    }

    @Test
    void ranksPublishedOffersEvenWhenTheIndexedChainAndSizeAreStale() throws Exception {
        runAsWorker("""
                update prices.search_product set chain_ids = '{902}' where key = '3850000000004';
                update prices.search_product set size_amount = 10 where key = '3850000000001';
                """);
        JsonNode hits = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("sort", "unit_price")
                .param("chains", "konzum").param("size", "1")).andExpect(status().isOk()));
        assertThat(keys(hits)).containsExactly("3850000000004");
        assertThat(hits.at("/items/0/quantity").isNull()).isTrue();
    }

    @Test
    void readsTheNewMainProductsOffersBeforeTheNextRebuild() throws Exception {
        runAsWorker("""
                insert into catalogue.product_link (member_key, product_key, method, from_day)
                values ('3850000000004', '3850000000001', 'owner', '2026-12-12')
                """);
        JsonNode hits = body(mvc.perform(get("/v1/search").param("q", "svjeze").param("sort", "price_asc")
                .param("chains", "spar")).andExpect(status().isOk()));
        assertThat(keys(hits)).containsExactly("3850000000004");
    }

    @Test
    void sortsByUnitPriceInsideTheTiersAndNamesEachPackSize() throws Exception {
        runAsWorker("insert into prices.search_state values (now(), true)");
        JsonNode byUnit = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("sort", "unit_price"))
                .andExpect(status().isOk()));

        // The fresh milk's 0.89 EUR a litre beats the long-life milk best match puts first; the jug has no size.
        assertThat(keys(byUnit)).containsExactly("3850000000004", "3850000000001", "3850000000003", "3850000000002");
        assertThat(byUnit.at("/items/2/quantity").asText()).isEqualTo("0.5");
        assertThat(byUnit.at("/items/2/unit").asText()).isEqualTo("l");
        assertThat(byUnit.at("/items/3/quantity").isNull()).isTrue();

        // A rebuild can become stale between pages. Keep the snapshot order but withhold its sizes.
        runAsWorker("update prices.search_state set results_prepared = false");
        JsonNode stale = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("sort", "unit_price"))
                .andExpect(status().isOk()));
        assertThat(keys(stale)).containsExactly("3850000000004", "3850000000001", "3850000000003", "3850000000002");
        assertThat(stale.at("/items/0/quantity").isNull()).isTrue();
        runAsWorker("update prices.search_state set results_prepared = true");

        // As a 2 l pack the long-life milk costs more but less a litre, so unit price and lowest price part ways.
        runAsWorker("update prices.search_product set size_amount = 2, min_unit_cents = 65 where key = '3850000000001'");

        JsonNode twoLitres = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("sort", "unit_price"))
                .andExpect(status().isOk()));
        assertThat(keys(twoLitres)).startsWith("3850000000001", "3850000000004");

        // Back at 1 l the long-life milk costs more a litre, yet the fresh milk without a size drops behind it.
        runAsWorker("update prices.search_product set size_amount = 1, min_unit_cents = 129 where key = '3850000000001';"
                + " update prices.search_product set size_amount = null, size_unit = null, min_unit_cents = null"
                + " where key = '3850000000004'");

        JsonNode unsized = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("sort", "unit_price"))
                .andExpect(status().isOk()));
        assertThat(keys(unsized)).startsWith("3850000000001", "3850000000004");

    }

    // 24 more products with every word of "mlijeko trajno", a page of full matches.
    private void addAPageOfLongLifeMilk() throws SQLException {
        runAsWorker("""
                insert into prices.search_product
                    (key, name, type_id, aisle_id, type_sure, chain_ids, stores, min_cents, folded_name, document)
                select 'konzum:' || n, 'Mlijeko trajno ' || n, 'milk', 'dairy', true, '{901}', 1, 100 + n,
                       'mlijeko trajno ' || n, to_tsvector('prices.hr', 'mlijeko trajno ' || n)
                from generate_series(1001, 1024) n;
                """);
    }

    @Test
    void addsProductsWithOnlySomeOfTheWordsOnlyWhenFewHoldThemAll() throws Exception {
        runAsWorker("update prices.search_product set chain_ids = '{901,902}' where key = '3850000000004'");

        JsonNode few = body(mvc.perform(get("/v1/search").param("q", "mlijeko trajno")).andExpect(status().isOk()));
        assertThat(few.path("total").asLong()).isEqualTo(4);

        addAPageOfLongLifeMilk();

        JsonNode many = body(mvc.perform(get("/v1/search").param("q", "mlijeko trajno").param("size", "100"))
                .andExpect(status().isOk()));
        assertThat(many.path("total").asLong()).isEqualTo(25);
        assertThat(keys(many)).doesNotContain("3850000000002", "3850000000003", "3850000000004");

        // Spar has one of them, so its own few full matches still let the other milks in.
        JsonNode inSpar = body(mvc.perform(get("/v1/search").param("q", "mlijeko trajno").param("chains", "spar"))
                .andExpect(status().isOk()));
        assertThat(inSpar.path("total").asLong()).isEqualTo(2);

        // The filters count the same products as the results.
        JsonNode facets = body(mvc.perform(get("/v1/search/facets").param("q", "mlijeko trajno")).andExpect(status().isOk()));
        assertThat(facets.at("/aisles/0/count").asLong()).isEqualTo(25);
        assertThat(facets.path("aisles")).hasSize(1);
    }

    @Test
    void neverListsAProductForASmallWordAlone() throws Exception {
        JsonNode result = body(mvc.perform(get("/v1/search").param("q", "trajno za")).andExpect(status().isOk()));

        assertThat(keys(result)).containsExactly("3850000000001");
    }

    @Test
    void namesTheSearchTablesRebuildSoACachedResultCanTellItIsOlder() throws Exception {
        runAsWorker("delete from prices.search_state;");

        mvc.perform(get("/v1/search/version")).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-cache"))
                .andExpect(jsonPath("$.rebuiltAt").value("none"));

        runAsWorker("insert into prices.search_state values ('2026-12-22 11:17:19+00');");

        mvc.perform(get("/v1/search/version")).andExpect(status().isOk())
                .andExpect(jsonPath("$.rebuiltAt").value(startsWith("2026-12-22 ")));
    }

    @Test
    void findsAWordFormThroughItsLemma() throws Exception {
        JsonNode genitive = body(mvc.perform(get("/v1/search").param("q", "mlijeka")).andExpect(status().isOk()));

        assertThat(keys(genitive)).first().isEqualTo("3850000000001");
    }

    @Test
    void showsNoPriceForAChainWhosePricesAreGoneThoughItsNewestHistoryRowHoldsOne() throws Exception {
        // A chain whose file stops coming loses its current prices and writes no closing history row.
        changeStorePrices("delete from prices.current_price where chain_product_id = 932");

        JsonNode milk = body(mvc.perform(get("/v1/search").param("q", "0003850000000001")).andExpect(status().isOk()));
        JsonNode chains = milk.path("items").get(0).path("chains");
        assertThat(chains).hasSize(1);
        assertThat(chains.get(0).path("chain").asString()).isEqualTo("konzum");
        assertThat(chains.get(0).path("minPrice").path("amountCents").asLong()).isEqualTo(129);
    }

    @Test
    void searchesWaitForTheCurrentGroups() throws Exception {
        runAsWorker("update prices.price_group_state set version = 'older'");
        mvc.perform(get("/v1/search").param("q", "mlijeko")).andExpect(status().isServiceUnavailable());
        markPriceGroupsCurrent();
        mvc.perform(get("/v1/search").param("q", "mlijeko")).andExpect(status().isOk());
    }

    @Test
    void liveOffersKeepTheClaimCorrectionOnlyForTheReviewedListing() throws Exception {
        runAsWorker("""
                insert into prices.chain_product (id, chain_id, code, product_id, barcode, name, first_seen)
                overriding system value values (930, 901, 'old', 924, '3850000000004', 'Mlijeko bez glutena', '2025-12-01');
                update prices.chain_product set name = 'Mlijeko, bez šećera' where id = 935;
                insert into prices.search_hit values ('3850000000004', jsonb_build_array(jsonb_build_object(
                    'chain', 'konzum', 'code', '5', 'name', 'Mlijeko', 'guarded_source', md5(regexp_replace(lower('Mlijeko bez šećera'), '(?<![0-9])[^[:alnum:]]+', ' ', 'g')))));
                update prices.search_state set results_prepared = false;
                """);

        JsonNode guarded = body(mvc.perform(get("/v1/search").param("q", "mlijeko")).andExpect(status().isOk()));
        assertThat(guarded.at("/items/1/chains/0/name").asString()).isEqualTo("Mlijeko");

        changeStorePrices("""
                update prices.chain_product set name = 'Mlijeko bez šećera' where id = 930;
                update prices.current_price set chain_product_id = 930 where chain_product_id = 935;
                """);
        JsonNode switched = body(mvc.perform(get("/v1/search").param("q", "mlijeko")).andExpect(status().isOk()));
        assertThat(switched.at("/items/1/chains/0/name").asString()).isEqualTo("Mlijeko");

        runAsWorker("update prices.chain_product set name = 'Mlijeko novo' where id = 930");
        JsonNode changed = body(mvc.perform(get("/v1/search").param("q", "mlijeko")).andExpect(status().isOk()));
        assertThat(changed.at("/items/1/chains/0/name").asString()).isEqualTo("Mlijeko novo");
    }

    @Test
    void showsThePreparedPricesOnlyWhileNoRebuildIsDue() throws Exception {
        runAsWorker("""
                insert into prices.search_hit values ('3850000000004', '[{"chain": "spar", "code": "9", "name": "Prepared",
                    "price_date": "2026-12-06", "min_cents": 77, "max_cents": 79, "avg_cents": 78}]');
                delete from prices.search_state;
                insert into prices.price_group_state (version, filled_at)
                    values ('2026-12-07|2026-12-07T14:07:32.000Z', now()) on conflict (id) do update set filled_at = excluded.filled_at;
                insert into prices.search_state values (now(), true);
                """);

        // The long-life milk was not prepared, so it is looked up live.
        JsonNode prepared = body(mvc.perform(get("/v1/search").param("q", "mlijeko")).andExpect(status().isOk()));
        assertThat(prepared.at("/items/0/quantity").asText()).isEqualTo("1");
        assertThat(prepared.at("/items/0/chains")).hasSize(2);
        assertThat(prepared.at("/items/1/chains/0/chain").asString()).isEqualTo("spar");
        assertThat(prepared.at("/items/1/chains/0/avgPrice/amountCents").asLong()).isEqualTo(78);
        assertThat(prepared.at("/items/1/chains/0/brand").isNull()).isTrue();

        // A rolled back worker rebuilds the search without preparing results.
        runAsWorker("update prices.search_state set results_prepared = false");

        JsonNode unprepared = body(mvc.perform(get("/v1/search").param("q", "mlijeko")).andExpect(status().isOk()));
        assertThat(unprepared.at("/items/1/chains/0/chain").asString()).isEqualTo("konzum");

        // A change of product links asks for a rebuild this way.
        runAsWorker("update prices.search_state set results_prepared = true, rebuilt_at = '-infinity'");

        JsonNode relinked = body(mvc.perform(get("/v1/search").param("q", "mlijeko")).andExpect(status().isOk()));
        assertThat(relinked.at("/items/1/chains/0/chain").asString()).isEqualTo("konzum");

        runAsWorker("update prices.search_state set rebuilt_at = now()");

        // An import after the rebuild makes the prepared prices a day old.
        runAsWorker("update prices.archive_version set imported_at = now() + interval '1 minute'");

        runAsWorker("update prices.chain_product set size_amount=25, size_unit='l' where id=932");
        JsonNode detail = body(mvc.perform(get("/v1/products/3850000000001")).andExpect(status().isOk()));
        assertThat(detail.path("quantity").isNull()).isTrue();
        assertThat(detail.path("unit").isNull()).isTrue();
        JsonNode due = body(mvc.perform(get("/v1/search").param("q", "mlijeko")).andExpect(status().isOk()));
        assertThat(due.at("/items/0/quantity").isNull()).isTrue();
        assertThat(due.at("/items/0/unit").isNull()).isTrue();
        assertThat(due.at("/items/1/chains/0/chain").asString()).isEqualTo("konzum");
        assertThat(due.at("/items/1/chains/0/avgPrice/amountCents").asLong()).isEqualTo(89);
    }

    @Test
    void findsABarcodeAndKeepsToTheAskedChains() throws Exception {
        JsonNode barcode = body(mvc.perform(get("/v1/search").param("q", "0003850000000003")).andExpect(status().isOk()));
        assertThat(keys(barcode)).containsExactly("3850000000003");

        JsonNode spar = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("chains", "SPAR"))
                .andExpect(status().isOk()));
        assertThat(keys(spar)).containsExactly("3850000000001");

        JsonNode none = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("chains", "nobody"))
                .andExpect(status().isOk()));
        assertThat(keys(none)).isEmpty();
    }

    private JsonNode facets(String... parameters) throws Exception {
        var request = get("/v1/search/facets").param("q", "mlijeko");

        for (int i = 0; i < parameters.length; i += 2) request.param(parameters[i], parameters[i + 1]);

        return body(mvc.perform(request).andExpect(status().isOk()));
    }

    private void nameTheBrands() throws SQLException {
        runAsWorker("""
                update prices.search_product set brand = 'Dukat, d.d.' where key in ('3850000000001', '3850000000003');
                update prices.search_product set brand = 'DUKAT, D.D.' where key = '3850000000004';
                update prices.search_product set brand = 'Luminarc' where key = '3850000000002';
                """);
    }

    @Test
    void countsEveryMatchByAisleTypeAndBrand() throws Exception {
        nameTheBrands();

        JsonNode all = facets();
        ApiContract.assertMatches("SearchFacetsDto", all);
        assertThat(all.at("/aisles/0/id").asString()).isEqualTo("dairy");
        assertThat(all.at("/aisles/0/count").asLong()).isEqualTo(3);
        assertThat(all.at("/aisles/0/types/0/id").asString()).isEqualTo("milk");
        assertThat(all.at("/aisles/0/types/0/count").asLong()).isEqualTo(2);
        assertThat(all.at("/aisles/1/types/0/id").asString()).isEqualTo("jugs");
        // Two spellings are one brand, shown as most products write it.
        assertThat(all.path("brands")).hasSize(2);
        assertThat(all.at("/brands/0/name").asString()).isEqualTo("Dukat, d.d.");
        assertThat(all.at("/brands/0/count").asLong()).isEqualTo(3);
    }

    @Test
    void countsEachFilterUnderTheOtherAndKeepsWhatItRulesOutAtZero() throws Exception {
        nameTheBrands();

        JsonNode dairy = facets("aisles", "dairy");
        assertThat(dairy.at("/aisles/1/count").asLong()).isEqualTo(1);
        assertThat(dairy.at("/brands/1/name").asString()).isEqualTo("Luminarc");
        assertThat(dairy.at("/brands/1/count").asLong()).isZero();

        JsonNode luminarc = facets("brand", "LUMINARC");
        assertThat(luminarc.at("/aisles/0/id").asString()).isEqualTo("kitchen");
        assertThat(luminarc.at("/aisles/1/count").asLong()).isZero();
        assertThat(luminarc.at("/brands/0/count").asLong()).isEqualTo(3);

        JsonNode spar = facets("chains", "spar");
        assertThat(spar.path("aisles")).hasSize(1);
        assertThat(facets("chains", "nobody").path("aisles")).isEmpty();
    }

    @Test
    void narrowsTheMatchesToAnyOfTheAislesOrTypesAndAnyOfTheBrands() throws Exception {
        nameTheBrands();

        JsonNode either = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("aisles", "kitchen")
                .param("types", "flavoured-milk")).andExpect(status().isOk()));
        assertThat(keys(either)).containsExactly("3850000000003", "3850000000002");
        assertThat(either.path("total").asLong()).isEqualTo(2);

        // The comma belongs to the brand's name.
        JsonNode brand = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("types", "milk")
                .param("brand", "dukat, d.d.")).andExpect(status().isOk()));
        assertThat(keys(brand)).containsExactly("3850000000001", "3850000000004");
    }

    @Test
    void findsTheExactNameDespiteItsPunctuationAndSortsByName() throws Exception {
        JsonNode exact = body(mvc.perform(get("/v1/search").param("q", "Mlijeko trajno 2,8% 1L")).andExpect(status().isOk()));
        assertThat(keys(exact)).first().isEqualTo("3850000000001");

        JsonNode byName = body(mvc.perform(get("/v1/search").param("q", "mlijeko").param("sort", "name"))
                .andExpect(status().isOk()));
        assertThat(keys(byName)).containsExactly("3850000000003", "3850000000004", "3850000000001", "3850000000002");
    }

    @Test
    void findsALinkedBarcodeUnderItsMainProduct() throws Exception {
        runAsWorker("""
                insert into catalogue.product_link (member_key, product_key, method, from_day)
                values ('3850000000009', '3850000000001', 'owner', '2026-12-12')
                """);

        JsonNode linked = body(mvc.perform(get("/v1/search").param("q", "3850000000009")).andExpect(status().isOk()));
        assertThat(keys(linked)).containsExactly("3850000000001");
    }

    @Test
    void refusesAnEmptyQueryAnUnknownSortAndATooLargePage() throws Exception {
        mvc.perform(get("/v1/search").param("q", " ")).andExpect(status().isBadRequest());
        mvc.perform(get("/v1/search").param("q", "mlijeko").param("sort", "random")).andExpect(status().isBadRequest());
        mvc.perform(get("/v1/search").param("q", "mlijeko").param("size", "101")).andExpect(status().isBadRequest());
    }
}
