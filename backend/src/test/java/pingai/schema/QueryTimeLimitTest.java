package pingai.schema;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Properties;

import org.junit.jupiter.api.Test;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import pingai.support.PingaiPostgres;

/** The limit reaches Postgres as a connection option, which only a real server can confirm. */
@Testcontainers
class QueryTimeLimitTest {

    @Container
    private static final PostgreSQLContainer POSTGRES = PingaiPostgres.container();

    @Test
    void theAppsConnectionsLimitHowLongAQueryRuns() throws IOException, SQLException {
        Properties app = new Properties();
        try (Reader file = Files.newBufferedReader(Path.of("src/main/resources/application.properties"))) {
            app.load(file);
        }

        Properties login = new Properties();
        login.setProperty("user", POSTGRES.getUsername());
        login.setProperty("password", POSTGRES.getPassword());
        login.setProperty("options", app.getProperty("spring.datasource.hikari.data-source-properties.options"));

        try (Connection connection = DriverManager.getConnection(POSTGRES.getJdbcUrl(), login);
                Statement statement = connection.createStatement();
                ResultSet limit = statement.executeQuery("show statement_timeout")) {
            assertThat(limit.next()).isTrue();
            assertThat(limit.getString(1)).isEqualTo("30s");
        }
    }
}
