package pingai.support;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;

import org.flywaydb.core.Flyway;
import org.springframework.boot.testcontainers.context.ImportTestcontainers;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Runs the test on PostgreSQL migrated by Flyway, with Hibernate only validating, the way dev and production run:
 * Flyway as the migrator login and the app as the backend login, with the grants of db/database-roles.sql.
 * Every class with it shares one container and, on the same base class, one Spring context.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Documented
@ImportTestcontainers(MigratedPostgres.Database.class)
@TestPropertySource(properties = {
        "spring.flyway.enabled=true",
        "spring.jpa.hibernate.ddl-auto=validate",
        // The backend login's own path would find a native query that forgot its app. or auth. prefix.
        "spring.datasource.hikari.connection-init-sql=set search_path = public",
        // The DDL Hibernate would create, which SchemaDriftTest compares with the migrated tables.
        "spring.jpa.properties.jakarta.persistence.schema-generation.scripts.action=create",
        "spring.jpa.properties.jakarta.persistence.schema-generation.scripts.create-target=" + MigratedPostgres.HIBERNATE_DDL,
        "spring.jpa.properties.hibernate.hbm2ddl.schema-generation.script.append=false",
        "spring.jpa.properties.hibernate.hbm2ddl.delimiter=;"
})
public @interface MigratedPostgres {

    String HIBERNATE_DDL = "target/hibernate-create.sql";

    final class Database {

        private static boolean prepared;

        private Database() {
        }

        public static PostgreSQLContainer postgres() {
            return SharedContainer.POSTGRES;
        }

        /** Commits on its own, since the backend login may only read prices; delete the rows after the test. */
        public static void runAsWorker(String sql) throws SQLException {
            try (Connection connection = DatabaseRoles.connect(postgres(), postgres().getDatabaseName(), DatabaseRoles.WORKER);
                 Statement statement = connection.createStatement()) {
                statement.execute(sql);
            }
        }

        /** For a statement that touches current_price: price_group follows it, as the worker writes both in one import. */
        public static void changeStorePrices(String sql) throws SQLException {
            runAsWorker(sql + """
                    ;
                    delete from prices.price_group;
                    insert into prices.price_group (chain_product_id, price_cents, special_cents, store_ids)
                    select chain_product_id, price_cents, coalesce(special_cents, 0), array_agg(store_id order by store_id)
                    from prices.current_price where available is distinct from false
                    group by 1, 2, 3;
                    """);
        }

        public static void markPriceGroupsCurrent() throws SQLException {
            runAsWorker("""
                    insert into prices.price_group_state (version, filled_at)
                    select to_char(data_date, 'YYYY-MM-DD') || '|' ||
                           to_char(updated at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), now()
                    from prices.archive_version order by data_date desc, updated desc limit 1
                    on conflict (id) do update set version = excluded.version, filled_at = excluded.filled_at;
                    """);
        }

        /** Each chain product's history row from its current prices, as the worker writes it in the same import. */
        public static void recordPriceHistory() throws SQLException {
            runAsWorker("""
                    delete from prices.chain_price_history;
                    insert into prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores)
                    select chain_product_id, '2026-12-07', round(sum(cents::numeric * stores) / sum(stores)), min(cents), max(cents),
                           sum(stores)
                    from (select chain_product_id, cardinality(store_ids) as stores,
                                 least(price_cents, coalesce(nullif(special_cents, 0), price_cents)) as cents
                          from prices.price_group) priced
                    group by chain_product_id;
                    """);
        }

        @DynamicPropertySource
        static void logins(DynamicPropertyRegistry registry) throws Exception {
            prepareOnce();

            registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
            registry.add("spring.datasource.url", () -> postgres().getJdbcUrl());
            registry.add("spring.datasource.username", () -> DatabaseRoles.BACKEND);
            registry.add("spring.datasource.password", () -> DatabaseRoles.password(DatabaseRoles.BACKEND));
            registry.add("spring.flyway.user", () -> DatabaseRoles.MIGRATOR);
            registry.add("spring.flyway.password", () -> DatabaseRoles.password(DatabaseRoles.MIGRATOR));
        }

        // A new database the way a new server gets one: roles first, migrations as the migrator, then the roles
        // again, because tables a migration made in public and moved into app carry no grants yet.
        private static synchronized void prepareOnce() throws Exception {
            if (prepared) {
                return;
            }

            PostgreSQLContainer postgres = postgres();
            postgres.start();
            DatabaseRoles.apply(postgres, postgres.getDatabaseName());

            Flyway.configure()
                    .dataSource(postgres.getJdbcUrl(), DatabaseRoles.MIGRATOR, DatabaseRoles.password(DatabaseRoles.MIGRATOR))
                    .locations("filesystem:src/main/resources/db/migration")
                    .load()
                    .migrate();

            DatabaseRoles.apply(postgres, postgres.getDatabaseName());
            prepared = true;
        }

        // Kept out of Database, so @ImportTestcontainers makes no bean of it that a context close would stop.
        private static final class SharedContainer {

            private static final PostgreSQLContainer POSTGRES = PingaiPostgres.container();
        }
    }
}
