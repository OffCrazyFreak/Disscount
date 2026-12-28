package pingai.schema;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import pingai.support.DatabaseRoles;
import pingai.support.PingaiPostgres;

/**
 * The grants of db/database-roles.sql on a database with both the Flyway and the drizzle tables: each runtime
 * login reaches only its own schemas plus the few columns it reads across, and the migrator owns everything.
 */
@Testcontainers
class DatabaseRolesTest {

    @Container
    private static final PostgreSQLContainer POSTGRES = PingaiPostgres.container();

    private static final Path FLYWAY_MIGRATIONS = Path.of("src/main/resources/db/migration");
    private static final Path DRIZZLE_MIGRATIONS = Path.of("../frontend/drizzle");

    private static final String DATABASE = "roles";

    @BeforeAll
    static void migrateANewDatabaseTheWayANewServerDoes() throws Exception {
        try (Connection owner = POSTGRES.createConnection(""); Statement statement = owner.createStatement()) {
            statement.execute("create database " + DATABASE);
        }

        DatabaseRoles.apply(POSTGRES, DATABASE);

        Flyway.configure()
                .dataSource(DatabaseRoles.url(POSTGRES, DATABASE), DatabaseRoles.MIGRATOR,
                        DatabaseRoles.password(DatabaseRoles.MIGRATOR))
                .locations("filesystem:" + FLYWAY_MIGRATIONS)
                .load()
                .migrate();

        try (Connection migrator = DatabaseRoles.connect(POSTGRES, DATABASE, DatabaseRoles.MIGRATOR);
                Statement statement = migrator.createStatement()) {
            for (Path file : drizzleMigrations()) {
                statement.execute(Files.readString(file));
            }
        }

        DatabaseRoles.apply(POSTGRES, DATABASE);
    }

    @Test
    void theBackendWritesItsOwnTablesAndOnlyAppendsToTheAdminAudit() throws SQLException {
        allowed(DatabaseRoles.BACKEND, "insert into app.app_user (id, account_type, created_at) values (gen_random_uuid(), 'CONSUMER', now())");
        allowed(DatabaseRoles.BACKEND, "update app.app_user set username = null where false");
        allowed(DatabaseRoles.BACKEND, "delete from app.wallet_card where false");
        allowed(DatabaseRoles.BACKEND, "update app.shopping_list set link_access = null where false");
        allowed(DatabaseRoles.BACKEND, "update app.contact_message set email = null, full_name = null where false");
        allowed(DatabaseRoles.BACKEND, "insert into app.admin_audit (id, actor_user_id, target_user_id, action, occurred_at) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'DELETE_USER', now())");
        allowed(DatabaseRoles.BACKEND, "select count(*) from app.admin_audit");

        refused(DatabaseRoles.BACKEND, "update app.admin_audit set action = 'DELETE_USER'");
        refused(DatabaseRoles.BACKEND, "delete from app.admin_audit");
        refused(DatabaseRoles.BACKEND, "truncate app.admin_audit");
        refused(DatabaseRoles.BACKEND, "create table app.not_yours (id int)");
    }

    @Test
    void nextJsOnlyAppendsToTheSecurityEventsAndTheBackendCannotReachThem() throws SQLException {
        allowed(DatabaseRoles.WEB, "insert into web.security_event (event_type, outcome) values ('session_logout', 'success')");
        allowed(DatabaseRoles.WEB, "select count(*) from web.security_event");

        refused(DatabaseRoles.WEB, "update web.security_event set ip_address = null");
        refused(DatabaseRoles.WEB, "delete from web.security_event");
        refused(DatabaseRoles.WEB, "truncate web.security_event");
        refused(DatabaseRoles.WEB, "select web.purge_security_events()");
        refused(DatabaseRoles.WEB, "select app.purge_admin_audit()");

        refused(DatabaseRoles.BACKEND, "select * from web.security_event");
        refused(DatabaseRoles.BACKEND, "insert into web.security_event (event_type, outcome) values ('session_logout', 'success')");
    }

    @Test
    void theWorkerWritesOnlyThePricesAndTheBackendOnlyReadsThem() throws SQLException {
        allowed(DatabaseRoles.WORKER, "insert into prices.chain (code, first_seen) values ('roles-test', current_date)");
        allowed(DatabaseRoles.WORKER, "update prices.current_price set price_cents = price_cents where false");
        allowed(DatabaseRoles.WORKER, "delete from prices.current_price where false");
        allowed(DatabaseRoles.WORKER, "select prices.keep_price_change_partitions(current_date)");
        for (String table : List.of("price_group", "price_group_state", "price_group_check")) {
            allowed(DatabaseRoles.WORKER, "insert into prices.%1$s select * from prices.%1$s where false".formatted(table));
            allowed(DatabaseRoles.WORKER, "update prices.%s set %s where false".formatted(table,
                    table.equals("price_group") ? "price_cents = 0" : "version = ''"));
            allowed(DatabaseRoles.WORKER, "delete from prices.%s where false".formatted(table));
            allowed(DatabaseRoles.BACKEND, "select count(*) from prices.%s".formatted(table));
            refused(DatabaseRoles.WORKER, "truncate prices.%s".formatted(table));
            refused(DatabaseRoles.BACKEND, "delete from prices.%s where false".formatted(table));
        }

        allowed(DatabaseRoles.WORKER, "insert into prices.price_change (data_date, chain_product_id, store_id) values (current_date, 1, 1)");
        allowed(DatabaseRoles.BACKEND, "select count(*) from prices.current_price");
        allowed(DatabaseRoles.BACKEND, "select count(*) from prices.price_change");

        refused(DatabaseRoles.WORKER, "select * from app.app_user");
        allowed(DatabaseRoles.WORKER, "select ean, deleted_at, shopping_list_id from app.shopping_list_item");
        allowed(DatabaseRoles.WORKER, "select id, deleted_at from app.shopping_list");
        refused(DatabaseRoles.WORKER, "select name from app.shopping_list_item");
        refused(DatabaseRoles.WORKER, "select * from app.shopping_list");
        refused(DatabaseRoles.WORKER, "update app.shopping_list_item set deleted_at = deleted_at where false");
        refused(DatabaseRoles.WORKER, "select app.purge_admin_audit()");
        refused(DatabaseRoles.WORKER, "select * from auth.\"user\"");
        refused(DatabaseRoles.WORKER, "create table prices.not_yours (id int)");
        assertThatThrownBy(() -> allowed(DatabaseRoles.WORKER, "drop table prices.chain_day"))
                .hasMessageContaining("must be owner");
        refused(DatabaseRoles.BACKEND, "insert into prices.chain (code, first_seen) values ('backend', current_date)");
        refused(DatabaseRoles.BACKEND, "select prices.keep_price_change_partitions(current_date)");
        refused(DatabaseRoles.WEB, "select * from prices.current_price");
    }

    @Test
    void theWorkerReadsWhoWatchesWhatToWriteAlertsAndNeverANameOrAddress() throws SQLException {
        allowed(DatabaseRoles.WORKER, "select user_id, product_api_id, watch_type, threshold_value, deleted_at from app.watchlist_item");
        allowed(DatabaseRoles.WORKER, "select user_id, store_name from app.pinned_store");
        allowed(DatabaseRoles.WORKER, "select id, deleted_at from app.app_user");
        allowed(DatabaseRoles.WORKER, "update app.watch_state set on_offer = false where false");
        allowed(DatabaseRoles.WORKER, "delete from app.notification where false");
        allowed(DatabaseRoles.WORKER, "insert into app.alert_run (data_date, version_updated, watches, alerts) values ('2026-01-01', now(), 0, 0)");

        refused(DatabaseRoles.WORKER, "select username from app.app_user");
        refused(DatabaseRoles.WORKER, "select image from app.app_user");
        refused(DatabaseRoles.WORKER, "select * from app.pinned_place");
        refused(DatabaseRoles.WORKER, "update app.watchlist_item set deleted_at = deleted_at where false");
        refused(DatabaseRoles.WEB, "select * from app.notification");
    }

    @Test
    void theWorkerWritesTheProductLinksAndTheBackendOnlyReadsThem() throws SQLException {
        allowed(DatabaseRoles.WORKER, "insert into catalogue.product_link (member_key, product_key, method, from_day) "
                + "values ('1', '1', 'owner', current_date)");
        allowed(DatabaseRoles.WORKER, "insert into catalogue.product_link (member_key, product_key, method, from_day) "
                + "values ('3', '1', 'owner', current_date)");
        assertThatThrownBy(() -> allowed(DatabaseRoles.WORKER, "insert into catalogue.product_link "
                + "(member_key, product_key, method, from_day) values ('1', '4', 'owner', current_date)"))
                .hasMessageContaining("would chain two links");
        allowed(DatabaseRoles.WORKER, "delete from catalogue.product_link where member_key in ('1', '3')");
        allowed(DatabaseRoles.BACKEND, "select count(*) from catalogue.current_link");

        refused(DatabaseRoles.BACKEND, "insert into catalogue.product_link (member_key, product_key, method, from_day) "
                + "values ('2', '2', 'owner', current_date)");
        refused(DatabaseRoles.WEB, "select * from catalogue.product_link");
        refused(DatabaseRoles.WORKER, "create table catalogue.not_yours (id int)");
    }

    @Test
    void thePartitionFunctionKeepsNinetyDaysOfMonths() throws SQLException {
        allowed(DatabaseRoles.WORKER, "select prices.keep_price_change_partitions('2026-01-15')");
        allowed(DatabaseRoles.WORKER, "select prices.keep_price_change_partitions('2026-05-10')");

        assertThat(single("""
                select string_agg(c.relname, ',' order by c.relname) from pg_inherits i
                join pg_class c on c.oid = i.inhrelid where i.inhparent = 'prices.price_change'::regclass
                and c.relname < 'price_change_2026_07'
                """)).isEqualTo("price_change_2026_02,price_change_2026_05,price_change_2026_06");
    }

    @Test
    void theAdminPurgeDeletesOnlyRowsOlderThanTwelveMonths() throws SQLException {
        UUID expired = UUID.randomUUID();
        UUID kept = UUID.randomUUID();

        allowed(DatabaseRoles.BACKEND, adminAuditRow(expired, "12 months 1 day"));
        allowed(DatabaseRoles.BACKEND, adminAuditRow(kept, "11 months 29 days"));
        allowed(DatabaseRoles.BACKEND, "select app.purge_admin_audit()");

        assertThat(single("select count(*) from app.admin_audit where actor_user_id = '%s'".formatted(expired))).isEqualTo("0");
        assertThat(single("select count(*) from app.admin_audit where actor_user_id = '%s'".formatted(kept))).isEqualTo("1");
    }

    @Test
    void theSecurityEventPurgeClearsAddressesAt29DaysAndDeletesFailuresAt30AndTheRestAt12Months() throws SQLException {
        UUID user = UUID.randomUUID();

        allowed(DatabaseRoles.WEB, securityEventRow(user, "authn_login_success", "success", "28 days"));
        allowed(DatabaseRoles.WEB, securityEventRow(user, "authn_password_change", "success", "29 days 1 hour"));
        allowed(DatabaseRoles.WEB, securityEventRow(user, "authn_login_fail", "failure", "29 days 23 hours"));
        allowed(DatabaseRoles.WEB, securityEventRow(user, "authn_reauth_fail", "failure", "30 days 1 hour"));
        allowed(DatabaseRoles.WEB, securityEventRow(user, "authn_login_blocked_breached", "blocked", "11 months"));
        allowed(DatabaseRoles.WEB, securityEventRow(user, "session_logout", "success", "12 months 1 day"));

        allowed(DatabaseRoles.BACKEND, "select * from web.purge_security_events()");

        assertThat(single("""
                select string_agg(event_type || ':' || (ip_address is not null) || ':' || (user_agent is not null), ',' order by occurred_at desc)
                from web.security_event where user_id = '%s'
                """.formatted(user))).isEqualTo(String.join(",",
                "authn_login_success:true:true",
                "authn_password_change:false:false",
                "authn_login_fail:false:false",
                "authn_login_blocked_breached:false:false"));
    }

    @Test
    void theWorkerSendsPushAndCannotSignADeviceUpOrReadAChoice() throws SQLException {
        allowed(DatabaseRoles.WORKER, "select id, user_id, endpoint, p256dh, auth, locale, failures, failing_since from app.push_subscription");
        allowed(DatabaseRoles.WORKER, "update app.push_subscription set failures = 1, failing_since = now(), last_success_at = null where false");
        allowed(DatabaseRoles.WORKER, "delete from app.push_subscription where false");
        allowed(DatabaseRoles.WORKER, "select user_id, push_hour from app.alert_settings");
        allowed(DatabaseRoles.WORKER, "delete from app.push_message where false");
        allowed(DatabaseRoles.WORKER, "select user_id, week_start, claimed_at from app.email_message");
        allowed(DatabaseRoles.WORKER, "insert into app.email_message (user_id, week_start, claimed_at) select user_id, week_start, claimed_at from app.email_message where false");
        allowed(DatabaseRoles.WORKER, "delete from app.email_message where false");
        refused(DatabaseRoles.WORKER, "update app.email_message set claimed_at = now() where false");

        refused(DatabaseRoles.WORKER, "select session_id from app.push_subscription");
        refused(DatabaseRoles.WORKER, "update app.push_subscription set endpoint = 'elsewhere' where false");
        refused(DatabaseRoles.WORKER, "update app.alert_settings set push_hour = 8 where false");
        refused(DatabaseRoles.WORKER, "select * from app.notification_choice");
    }

    @Test
    void theBackendNeverChangesAChoiceAndSeesWhichSessionsStillRun() throws SQLException {
        allowed(DatabaseRoles.BACKEND, "delete from app.notification_choice where false");
        allowed(DatabaseRoles.BACKEND, "select 1 from auth.session s where s.id = gen_random_uuid() and s.expires_at > now()");
        allowed(DatabaseRoles.BACKEND, "select 1 from auth.account a where a.user_id = gen_random_uuid() and a.provider_id = 'credential' and a.updated_at > now()");

        refused(DatabaseRoles.BACKEND, "update app.notification_choice set turned_on = true");
    }

    private static String adminAuditRow(UUID actor, String age) {
        return """
                insert into app.admin_audit (id, actor_user_id, action, occurred_at)
                values (gen_random_uuid(), '%s', 'READ_USER_LIST', (now() at time zone 'UTC') - interval '%s')
                """.formatted(actor, age);
    }

    private static String securityEventRow(UUID user, String eventType, String outcome, String age) {
        return """
                insert into web.security_event (user_id, event_type, outcome, ip_address, user_agent, occurred_at)
                values ('%s', '%s', '%s', '203.0.113.9', 'Firefox', (now() at time zone 'UTC') - interval '%s')
                """.formatted(user, eventType, outcome, age);
    }

    @Test
    void theBackendReadsOnlyTheLoginColumnsItShowsAndNeverDeletesALogin() throws SQLException {
        allowed(DatabaseRoles.BACKEND, """
                select u.id, u.email, greatest(u.last_login_at, max(s.created_at)), max(s.updated_at)
                from auth."user" u left join auth.session s on s.user_id = u.id group by u.id, u.email, u.last_login_at
                """);
        allowed(DatabaseRoles.BACKEND, "select email from auth.\"user\" where id = gen_random_uuid()");
        allowed(DatabaseRoles.BACKEND, "select id from auth.\"user\" where lower(email) = lower('ana@example.com')");
        allowed(DatabaseRoles.BACKEND, "delete from auth.session where expires_at < now() - interval '1 day'");
        allowed(DatabaseRoles.BACKEND, "update auth.session set ip_address = null where created_at < now() and ip_address is not null");

        refused(DatabaseRoles.BACKEND, "delete from auth.\"user\"");
        refused(DatabaseRoles.BACKEND, "update auth.\"user\" set email = email");
        refused(DatabaseRoles.BACKEND, "select name from auth.\"user\"");
        refused(DatabaseRoles.BACKEND, "select token from auth.session");
        refused(DatabaseRoles.BACKEND, "select password from auth.account");
        refused(DatabaseRoles.BACKEND, "select private_key from auth.jwks");
        refused(DatabaseRoles.BACKEND, "select * from auth.verification");
        refused(DatabaseRoles.BACKEND, "select * from web.store_location");
    }

    @Test
    void nextJsWritesTheLoginTablesAndOnlyAsksTheLedgerWhetherAnIdIsErased() throws SQLException {
        UUID login = UUID.randomUUID();

        allowed(DatabaseRoles.WEB, "insert into auth.\"user\" (id, name, email) values ('%s', 'n', '%s@example.com')".formatted(login, login));
        allowed(DatabaseRoles.WEB, "select private_key from auth.jwks");
        allowed(DatabaseRoles.WEB, """
                delete from auth."user" where id = '%s'
                and exists (select 1 from app.erasure_ledger where erasure_ledger.user_id = "user".id)
                """.formatted(login));

        refused(DatabaseRoles.WEB, "select erased_at from app.erasure_ledger");
        refused(DatabaseRoles.WEB, "insert into app.erasure_ledger (user_id, erased_at, scope) values (gen_random_uuid(), now(), 'account')");
        refused(DatabaseRoles.WEB, "select * from app.app_user");
        refused(DatabaseRoles.WEB, "select * from app.admin_audit");
    }

    // The erasure replay runs as the migrator, the one login besides Next.js that may delete a login.
    @Test
    void theMigratorOwnsEveryTableAndANewTableIsGrantedWithoutAnotherRun() throws SQLException {
        allowed(DatabaseRoles.MIGRATOR, "delete from auth.\"user\" where false");
        allowed(DatabaseRoles.MIGRATOR, "create table app.added_later (id int)");
        allowed(DatabaseRoles.BACKEND, "insert into app.added_later values (1)");
        refused(DatabaseRoles.WEB, "select * from app.added_later");
        allowed(DatabaseRoles.MIGRATOR, "drop table app.added_later");

        assertThat(single("""
                select count(*) from pg_tables
                where schemaname in ('app', 'auth', 'web', 'drizzle', 'prices', 'catalogue') and tableowner <> '%s'
                """.formatted(DatabaseRoles.MIGRATOR))).isEqualTo("0");
    }

    @Test
    void aSecondRunChangesNoGrant() throws Exception {
        String before = grants();

        DatabaseRoles.apply(POSTGRES, DATABASE);

        assertThat(grants()).isEqualTo(before);
    }

    // Grants per schema would silently miss every table still in public, so the script refuses to run that early.
    @Test
    void theScriptRefusesADatabaseWhoseTablesAreStillInPublic() throws Exception {
        String unmoved = "unmoved";

        try (Connection owner = POSTGRES.createConnection(""); Statement statement = owner.createStatement()) {
            statement.execute("create database " + unmoved);
        }

        try (Connection owner = ownerOf(unmoved); Statement statement = owner.createStatement()) {
            statement.execute(Files.readString(FLYWAY_MIGRATIONS.resolve("V1__tables_production_had.sql")));
        }

        assertThatThrownBy(() -> DatabaseRoles.apply(POSTGRES, unmoved))
                .hasMessageContaining("the tables are still in public");
    }

    private static List<Path> drizzleMigrations() throws IOException {
        try (Stream<Path> files = Files.list(DRIZZLE_MIGRATIONS)) {
            return files.filter(file -> file.getFileName().toString().matches("\\d{4}_.*\\.sql")).sorted().toList();
        }
    }

    private static void allowed(String role, String sql) throws SQLException {
        try (Connection connection = DatabaseRoles.connect(POSTGRES, DATABASE, role);
                Statement statement = connection.createStatement()) {
            statement.execute(sql);
        }
    }

    private static void refused(String role, String sql) {
        assertThatThrownBy(() -> allowed(role, sql))
                .as("%s: %s", role, sql)
                .hasMessageContaining("permission denied");
    }

    private static String grants() throws SQLException {
        return single("""
                select string_agg(format('%s %s %s', c.oid::regclass,
                           (select string_agg(item::text, ',' order by item::text) from unnest(c.relacl) item), (
                           select string_agg(a.attname || '=' || a.attacl::text, ',' order by a.attname)
                           from pg_attribute a where a.attrelid = c.oid and a.attacl is not null)), ';' order by c.oid::regclass::text)
                       || (select string_agg(d.defaclacl::text, ';' order by d.defaclacl::text) from pg_default_acl d)
                       || (select string_agg(format('%s %s %s', p.oid::regprocedure, pg_get_userbyid(p.proowner), p.proacl), ';'
                                             order by p.oid::regprocedure::text)
                           from pg_proc p join pg_namespace pn on pn.oid = p.pronamespace where pn.nspname in ('app', 'web', 'prices', 'catalogue'))
                from pg_class c join pg_namespace n on n.oid = c.relnamespace
                where n.nspname in ('app', 'auth', 'web', 'drizzle', 'prices', 'catalogue')
                """);
    }

    private static String single(String sql) throws SQLException {
        try (Connection owner = ownerOf(DATABASE); Statement statement = owner.createStatement();
                ResultSet rows = statement.executeQuery(sql)) {
            rows.next();
            return rows.getString(1);
        }
    }

    private static Connection ownerOf(String database) throws SQLException {
        return DriverManager.getConnection(DatabaseRoles.url(POSTGRES, database), POSTGRES.getUsername(),
                POSTGRES.getPassword());
    }
}
