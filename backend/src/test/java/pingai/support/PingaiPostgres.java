package pingai.support;

import java.nio.file.Path;

import org.testcontainers.images.builder.ImageFromDockerfile;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** The database image dev and production run (db/Dockerfile): Postgres 17 with the Croatian search dictionary. */
public final class PingaiPostgres {

    private static final String IMAGE = new ImageFromDockerfile("pingai-db-test", false)
            .withFileFromPath(".", Path.of("../db"))
            .get();

    private PingaiPostgres() {}

    public static PostgreSQLContainer container() {
        return new PostgreSQLContainer(DockerImageName.parse(IMAGE).asCompatibleSubstituteFor("postgres"));
    }
}
