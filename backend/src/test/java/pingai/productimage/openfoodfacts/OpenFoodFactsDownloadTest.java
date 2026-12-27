package pingai.productimage.openfoodfacts;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.time.Duration;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import tools.jackson.databind.ObjectMapper;

class OpenFoodFactsDownloadTest {

    @Test
    @Timeout(20)
    void aPhotoWhoseBytesStopArrivingFailsAtItsDeadline() throws IOException {
        HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", exchange -> {
            exchange.sendResponseHeaders(200, 1000);
            exchange.getResponseBody().write(1);
            exchange.getResponseBody().flush();
        });
        server.start();

        try {
            OpenFoodFactsClient client = new OpenFoodFactsClient(new ObjectMapper(),
                    new OpenFoodFactsProperties("", ""));
            String url = "http://localhost:" + server.getAddress().getPort() + "/photo.jpg";

            assertThatThrownBy(() -> client.download(url, Duration.ofMillis(300)))
                    .isInstanceOf(IllegalStateException.class);
        } finally {
            server.stop(0);
        }
    }
}
