package pingai.schema;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

import pingai.shared.CanonicalBarcode;
import pingai.support.PingaiPostgres;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.configuration.FluentConfiguration;
import org.junit.jupiter.api.Test;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** The three ways a database reaches the latest version: new, from production's baseline and from dev's. */
@Testcontainers
class MigrationPathsTest {

    // The version dev and production run.
    @Container
    private static final PostgreSQLContainer POSTGRES = PingaiPostgres.container();

    private static final Path MIGRATIONS = Path.of("src/main/resources/db/migration");

    @Test
    void productionBaselinedAtOneEndsLikeANewDatabase() throws Exception {
        String production = createDatabase();
        runFile(production, "V1__tables_production_had.sql");

        flyway(production).baselineVersion("1").load().baseline();
        int applied = flyway(production).load().migrate().migrationsExecuted;

        assertThat(applied).isEqualTo(migrationCount() - 1);
        assertSameSchema(production, migratedFromNothing());
    }

    @Test
    void devBaselinedAtTwoEndsLikeANewDatabase() throws Exception {
        String dev = createDatabase();
        runFile(dev, "V1__tables_production_had.sql");
        runFile(dev, "V2__tables_added_since_august.sql");

        flyway(dev).baselineVersion("2").load().baseline();
        int applied = flyway(dev).load().migrate().migrationsExecuted;

        assertThat(applied).isEqualTo(migrationCount() - 2);
        assertSameSchema(dev, migratedFromNothing());
    }

    @Test
    void aDatabaseWithTablesButNoBaselineIsRefused() throws Exception {
        String unbaselined = createDatabase();
        runFile(unbaselined, "V1__tables_production_had.sql");

        assertThatThrownBy(() -> flyway(unbaselined).load().migrate())
                .hasMessageContaining("non-empty schema");
    }

    @Test
    void duplicateWatchesKeepTheNewestAndAnotherLiveOneIsRefused() throws Exception {
        String database = createDatabase();
        flyway(database).target("3").load().migrate();

        UUID user = UUID.randomUUID();
        UUID oldest = UUID.randomUUID();
        UUID newest = UUID.randomUUID();
        UUID middle = UUID.randomUUID();
        UUID alreadyDeleted = UUID.randomUUID();
        UUID otherType = UUID.randomUUID();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            statement.execute("insert into app_user (id, account_type, created_at) values ('%s', 'CONSUMER', now())".formatted(user));
            insertWatch(statement, oldest, user, "PERCENTAGE", 5, "2026-01-01", null);
            insertWatch(statement, newest, user, "PERCENTAGE", 15, "2026-03-01", null);
            insertWatch(statement, middle, user, "PERCENTAGE", 10, "2026-02-01", null);
            insertWatch(statement, alreadyDeleted, user, "PERCENTAGE", 20, "2026-04-01", "2026-04-02");
            insertWatch(statement, otherType, user, "ABSOLUTE", 1, "2026-01-01", null);
        }

        flyway(database).load().migrate();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            assertThat(liveIds(statement)).containsExactlyInAnyOrder(newest.toString(), otherType.toString());

            assertThatThrownBy(() -> insertWatch(statement, UUID.randomUUID(), user, "PERCENTAGE", 30, "2026-05-01", null))
                    .hasMessageContaining("ux_watchlist_item_user_product_type");

            insertWatch(statement, UUID.randomUUID(), user, "PERCENTAGE", 30, "2026-05-01", "2026-05-02");
        }
    }

    @Test
    void paddedBarcodesLoseTheirZerosAndInStoreCodesKeepThem() throws Exception {
        String database = createDatabase();
        flyway(database).target("8").load().migrate();

        UUID user = UUID.randomUUID();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            statement.execute("insert into app_user (id, account_type, created_at) values ('%s', 'CONSUMER', now())".formatted(user));
            for (String ean : List.of("0012345678905", "0212345678901", "3856021300547")) {
                statement.execute("""
                        insert into product_image_set (ean, chain_count, needs_review, pinned, store_listings)
                        values ('%s', 0, false, false, 0)
                        """.formatted(ean));
                statement.execute("""
                        insert into product_image (id, ean, source, status, rotation, report_count, created_at)
                        values ('%s', '%s', 'USER', 'PENDING', 0, 0, now())
                        """.formatted(UUID.randomUUID(), ean));
            }
            statement.execute("""
                    insert into watchlist_item (id, user_id, product_api_id, watch_type, threshold_value, created_at, updated_at)
                    values ('%s', '%s', '0000054490970', 'PERCENTAGE', 5, now(), now())
                    """.formatted(UUID.randomUUID(), user));
        }

        flyway(database).load().migrate();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            List<String> kept = List.of("12345678905", "0212345678901", "3856021300547");
            assertThat(strings(statement, "select ean from product_image_set")).containsExactlyInAnyOrderElementsOf(kept);
            assertThat(strings(statement, "select ean from product_image")).containsExactlyInAnyOrderElementsOf(kept);
            assertThat(strings(statement, "select product_api_id from watchlist_item")).containsExactly("54490970");
        }
    }

    @Test
    void chainKeysLoseSlashesAndSpacesUnlessAnotherProductHoldsOrSharesTheSafeSpelling() throws Exception {
        String database = createDatabase();
        flyway(database).target("23").load().migrate();

        UUID user = UUID.randomUUID();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            statement.execute("""
                    insert into prices.product (key) values
                        ('branka:3544/341200'), ('zoocity:Hunter oprsnica  M / L'), ('konzum:1/2'), ('konzum:1-2'),
                        ('spar:7 8'), ('spar:7/8'), ('ribola:5\u00a06'), ('3850000000001')
                    """);
            statement.execute("insert into app_user (id, account_type, created_at) values ('%s', 'CONSUMER', now())".formatted(user));
            statement.execute("""
                    insert into watchlist_item (id, user_id, product_api_id, watch_type, threshold_value, created_at, updated_at)
                    values ('%s', '%s', 'branka:3544/341200', 'PERCENTAGE', 5, now(), now())
                    """.formatted(UUID.randomUUID(), user));
        }

        flyway(database).load().migrate();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            assertThat(strings(statement, "select key from prices.product")).containsExactlyInAnyOrder(
                    "branka:3544-341200", "zoocity:Hunter-oprsnica-M-L", "konzum:1/2", "konzum:1-2", "spar:7-8", "spar:7/8",
                    "ribola:5-6", "3850000000001");
            assertThat(strings(statement, "select product_api_id from watchlist_item")).containsExactly("branka:3544-341200");
        }
    }

    @Test
    void savedListsAreNumberedPerUserInTheOrderTheyWereStored() throws Exception {
        String database = createDatabase();
        flyway(database).target("10").load().migrate();

        UUID picker = UUID.randomUUID();
        UUID other = UUID.randomUUID();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            for (UUID user : List.of(picker, other)) {
                statement.execute("insert into app_user (id, account_type, created_at) values ('%s', 'CONSUMER', now())".formatted(user));
            }

            for (SavedList list : SAVED_LISTS) {
                for (String key : List.of("zagreb", "split", "osijek")) {
                    list.insert(statement, picker, key);
                }
                list.insert(statement, other, "rijeka");
            }
        }

        flyway(database).load().migrate();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            for (SavedList list : SAVED_LISTS) {
                assertThat(strings(statement, list.numbered(picker))).as(list.table())
                        .containsExactly("zagreb=0", "split=1", "osijek=2");
                assertThat(strings(statement, list.numbered(other))).as(list.table()).containsExactly("rijeka=0");

                list.insert(statement, other, "pula");
                assertThat(strings(statement, list.numbered(other))).as("%s insert by an older image", list.table())
                        .containsExactly("pula=0", "rijeka=0");
            }
        }
    }

    @Test
    void theMigrationsBarcodeRuleMatchesTheJavaOne() throws Exception {
        String sql = Files.readString(MIGRATIONS.resolve("V9__strip_leading_zeros_from_barcodes.sql"));
        String function = sql.substring(sql.indexOf("CREATE FUNCTION"), sql.indexOf("$$;") + 3);

        List<String> codes = new ArrayList<>(List.of("", "   ", "konzum:0012345678905", " 0012345678905 ",
                "\t0012345678905\n", "\u000B0012345678905\r", "\u001F0012345678905", "\u20030012345678905\u3000",
                "\u00A00012345678905", "\t", "00000000"));
        for (int length = 1; length <= 18; length++) {
            for (int first = 0; first <= 99; first++) {
                String body = "%02d".formatted(first) + "1234567890123456".substring(0, Math.max(0, length - 2));
                for (String zeros : List.of("", "0", "00", "000")) {
                    codes.add(zeros + body.substring(0, Math.min(length, body.length())));
                }
            }
        }

        try (Connection connection = connect(createDatabase());
                Statement statement = connection.createStatement();
                PreparedStatement canonical = connection.prepareStatement("select pg_temp.canonical_barcode(?)")) {
            statement.execute(function);

            for (String code : codes) {
                canonical.setString(1, code);
                try (ResultSet row = canonical.executeQuery()) {
                    row.next();
                    assertThat(row.getString(1)).as("V9 against CanonicalBarcode for '%s'", code)
                            .isEqualTo(CanonicalBarcode.of(code));
                }
            }
        }
    }

    @Test
    void productsPricedInTheLastImportStayListedAfterTheWindowArrives() throws Exception {
        String withRun = createDatabase();
        flyway(withRun).target("10").load().migrate();
        try (Connection connection = connect(withRun); Statement statement = connection.createStatement()) {
            insertCatalogueRow(statement, "3850102101017", 4);
            insertCatalogueRow(statement, "3850102101024", 0);
            statement.execute("insert into app.product_image_import_run (kind, finished_at) values ('weekly-import', '2026-11-18 03:00')");
        }

        flyway(withRun).load().migrate();

        try (Connection connection = connect(withRun); Statement statement = connection.createStatement()) {
            assertThat(strings(statement, "select ean || ' ' || coalesce(last_seen_on::text, '-') from app.product_image_set order by ean"))
                    .containsExactly("3850102101017 2026-11-18", "3850102101024 -");
        }
    }

    // A database that never recorded an import still has priced products, which must not vanish from the sitemap.
    @Test
    void withoutARecordedImportPricedProductsCountAsSeenToday() throws Exception {
        String withoutRun = createDatabase();
        flyway(withoutRun).target("10").load().migrate();
        try (Connection connection = connect(withoutRun); Statement statement = connection.createStatement()) {
            insertCatalogueRow(statement, "3850102101017", 4);
        }

        flyway(withoutRun).load().migrate();

        try (Connection connection = connect(withoutRun); Statement statement = connection.createStatement()) {
            assertThat(strings(statement, "select (last_seen_on = current_date)::text from app.product_image_set"))
                    .containsExactly("true");
        }
    }

    @Test
    void anOwnerShareLinkBecomesEditAndOwnerIsRefusedAfterwards() throws Exception {
        String database = createDatabase();
        flyway(database).target("13").load().migrate();
        UUID owner = UUID.randomUUID();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            statement.execute("insert into app_user (id, account_type, created_at) values ('%s', 'CONSUMER', now())".formatted(owner));
            for (String access : List.of("OWNER", "VIEW")) {
                statement.execute("""
                        insert into shopping_list (id, created_at, updated_at, title, owner_id, link_access)
                        values (gen_random_uuid(), now(), now(), '%s', '%s', '%s')
                        """.formatted(access, owner, access));
            }
        }

        flyway(database).load().migrate();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            assertThat(strings(statement, "select title || '=' || link_access from shopping_list order by title"))
                    .containsExactly("OWNER=EDIT", "VIEW=VIEW");
            assertThatThrownBy(() -> statement.execute("update shopping_list set link_access = 'OWNER'"))
                    .hasMessageContaining("ck_shopping_list_link_access");
        }
    }

    @Test
    void messagesNobodyAskedForAreSwitchedOffAndNothingElseOnTheProfileChanges() throws Exception {
        String database = createDatabase();
        flyway(database).target("36").load().migrate();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            statement.execute("""
                    insert into app_user (id, username, account_type, created_at, notifications_push_enabled_at,
                            notifications_email_enabled_at, newsletter_enabled_at, feedback_contact_enabled_at)
                    values (gen_random_uuid(), 'all-on', 'CONSUMER', now(), now(), now(), now(), now()),
                           (gen_random_uuid(), 'newsletter-only', 'CONSUMER', now(), null, null, now(), null)
                    """);
        }

        flyway(database).load().migrate();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            assertThat(strings(statement, """
                    select username || ' ' || num_nonnulls(notifications_push_enabled_at, notifications_email_enabled_at,
                            newsletter_enabled_at) || ' ' || num_nonnulls(feedback_contact_enabled_at)
                    from app_user order by username
                    """)).containsExactly("all-on 0 1", "newsletter-only 0 0");
        }
    }

    private static void insertCatalogueRow(Statement statement, String ean, int storeListings) throws SQLException {
        statement.execute("""
                insert into app.product_image_set (ean, chain_count, needs_review, pinned, store_listings)
                values ('%s', 1, false, false, %d)
                """.formatted(ean, storeListings));
    }

    private record SavedList(String table, String key, String insert) {

        void insert(Statement statement, UUID user, String value) throws SQLException {
            statement.execute(insert.formatted(UUID.randomUUID(), user, value));
        }

        String numbered(UUID user) {
            return "select %s || '=' || sort_order from %s where user_id = '%s' order by sort_order, %s"
                    .formatted(key, table, user, key);
        }
    }

    // The inserts name no sort_order, the way a save before V11 and an older image during a deploy write.
    @Test
    void christmasRepairClearsOnlyAffectedWeeklySlotsAndInvalidatesTheSnapshot() throws Exception {
        String database = createDatabase();
        flyway(database).target("54").load().migrate();

        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            statement.execute("""
                    INSERT INTO prices.store_hours
                        (chain_code, store_code, weekly, exceptions, source, verified_at)
                    VALUES
                        ('studenac', 'both', '[[{"opens":"07:00","closes":"20:00"}],null,null,null,[],[],null]',
                         '[{"date":"2026-12-25","ranges":[]}]', 'chain', '2026-12-21 22:30+00'),
                        ('konzum', 'either', '[null,null,null,null,null,[],null]',
                         '[]', 'chain', '2026-12-21 22:45+00'),
                        ('ntl', 'one', '[null,null,null,null,[],[{"opens":"07:00","closes":"20:00"}],null]',
                         '[]', 'chain', '2026-12-21 22:31+00'),
                        ('ntl', 'later', '[null,null,null,null,[],[],null]',
                         '[]', 'chain', '2026-12-21 23:00+00'),
                        ('ntl', 'osm', '[null,null,null,null,[],[],null]',
                         '[]', 'osm', '2026-12-21 22:31+00'),
                        ('lidl', 'other', '[null,null,null,null,[],[],null]',
                         '[]', 'chain', '2026-12-21 22:31+00')
                    """);
            statement.execute("INSERT INTO prices.store_hours_compact (body, complete, built_at) VALUES ('{}', true, now())");

            flyway(database).load().migrate();

            assertThat(strings(statement, """
                    SELECT store_code || ':' || (weekly -> 4)::text || ':' || (weekly -> 5)::text
                    FROM prices.store_hours ORDER BY store_code
                    """)).containsExactly(
                    "both:null:null", "either:null:null", "later:[]:[]",
                    "one:null:[{\"opens\": \"07:00\", \"closes\": \"20:00\"}]", "osm:[]:[]", "other:[]:[]");
            assertThat(strings(statement, """
                    SELECT (weekly = '[[{"opens":"07:00","closes":"20:00"}],null,null,null,null,null,null]'::jsonb)::text
                    FROM prices.store_hours WHERE store_code = 'both'
                    """)).containsExactly("true");
            assertThat(strings(statement, """
                    SELECT exceptions -> 0 ->> 'date' FROM prices.store_hours WHERE store_code = 'both'
                    """)).containsExactly("2026-12-25");
            assertThat(strings(statement, "SELECT body FROM prices.store_hours_compact")).isEmpty();
        }
    }

    private static final List<SavedList> SAVED_LISTS = List.of(
            new SavedList("pinned_place", "place_api_id",
                    "insert into pinned_place (id, user_id, place_api_id, place_name) values ('%s', '%s', '%s', 'Mjesto')"),
            new SavedList("pinned_store", "store_api_id",
                    "insert into pinned_store (id, user_id, store_api_id, store_name) values ('%s', '%s', '%s', 'Trgovina')"),
            new SavedList("favorite_store", "store_key",
                    "insert into favorite_store (id, user_id, store_key) values ('%s', '%s', '%s')"));

    private static List<String> strings(Statement statement, String query) throws SQLException {
        List<String> values = new ArrayList<>();

        try (ResultSet rows = statement.executeQuery(query)) {
            while (rows.next()) {
                values.add(rows.getString(1));
            }
        }

        return values;
    }

    private static void insertWatch(Statement statement, UUID id, UUID user, String type, double threshold,
            String updatedOn, String deletedOn) throws SQLException {
        statement.execute("""
                insert into watchlist_item (id, user_id, product_api_id, watch_type, threshold_value, created_at, updated_at, deleted_at)
                values ('%s', '%s', '3850104', '%s', %s, '2026-01-01', '%s', %s)
                """.formatted(id, user, type, threshold, updatedOn, deletedOn == null ? "null" : "'" + deletedOn + "'"));
    }

    private static List<String> liveIds(Statement statement) throws SQLException {
        List<String> ids = new ArrayList<>();

        try (ResultSet rows = statement.executeQuery("select id from watchlist_item where deleted_at is null")) {
            while (rows.next()) {
                ids.add(rows.getString(1));
            }
        }

        return ids;
    }

    private static String migratedFromNothing() throws SQLException {
        String database = createDatabase();
        flyway(database).load().migrate();

        return database;
    }

    private static void assertSameSchema(String database, String reference) throws SQLException {
        try (Connection actual = connect(database); Connection expected = connect(reference)) {
            Catalog actualCatalog = Catalog.read(actual, Catalog.tables(actual));
            Catalog expectedCatalog = Catalog.read(expected, Catalog.tables(expected));

            assertThat(new HashSet<>(actualCatalog.columns())).isEqualTo(new HashSet<>(expectedCatalog.columns()));
            assertThat(new HashSet<>(actualCatalog.checks())).isEqualTo(new HashSet<>(expectedCatalog.checks()));
            assertThat(new HashSet<>(actualCatalog.keys())).isEqualTo(new HashSet<>(expectedCatalog.keys()));
            assertThat(new HashSet<>(actualCatalog.indexes())).isEqualTo(new HashSet<>(expectedCatalog.indexes()));
        }
    }

    private static FluentConfiguration flyway(String database) {
        return Flyway.configure()
                .dataSource(url(database), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("filesystem:" + MIGRATIONS);
    }

    private static long migrationCount() throws IOException {
        try (Stream<Path> files = Files.list(MIGRATIONS)) {
            return files.filter(file -> file.getFileName().toString().matches("V\\d+__.*\\.sql")).count();
        }
    }

    private static void runFile(String database, String file) throws SQLException, IOException {
        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            statement.execute(Files.readString(MIGRATIONS.resolve(file)));
        }
    }

    private static String createDatabase() throws SQLException {
        String name = "db_" + UUID.randomUUID().toString().replace("-", "");

        try (Connection admin = POSTGRES.createConnection(""); Statement statement = admin.createStatement()) {
            statement.execute("create database " + name);
        }

        return name;
    }

    // The watchlist test writes before V6 moves the tables into app and reads after, so both schemas resolve;
    // the container's URL already has a query string, hence the ampersand.
    private static Connection connect(String database) throws SQLException {
        return DriverManager.getConnection(url(database) + "&currentSchema=app,public", POSTGRES.getUsername(),
                POSTGRES.getPassword());
    }

    private static String url(String database) {
        return POSTGRES.getJdbcUrl().replace("/" + POSTGRES.getDatabaseName(), "/" + database);
    }
}
