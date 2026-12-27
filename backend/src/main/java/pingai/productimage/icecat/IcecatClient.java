package pingai.productimage.icecat;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;

import pingai.productimage.openfoodfacts.OpenFoodFactsClient;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@EnableConfigurationProperties(IcecatProperties.class)
public class IcecatClient {

    private final IcecatProperties properties;
    // Never follows a redirect, so the account's password goes to the index host only.
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

    IcecatClient(IcecatProperties properties) {
        this.properties = properties;
    }

    /** The import is off until an Open Icecat account is configured. */
    public boolean enabled() {
        return !properties.username().isBlank() && !properties.password().isBlank();
    }

    /** The gzipped index of every open data sheet (about 300 MB); the caller streams and closes it. */
    public InputStream openIndex() throws IOException, InterruptedException {
        String credentials = Base64.getEncoder().encodeToString(
                (properties.username() + ":" + properties.password()).getBytes(StandardCharsets.UTF_8));
        HttpRequest request = HttpRequest.newBuilder(URI.create(properties.indexUrl()))
                .header("User-Agent", "PingAI/1.0 (https://pingai.eu)")
                .header("Authorization", "Basic " + credentials)
                .timeout(Duration.ofSeconds(60))
                .build();

        HttpResponse<InputStream> response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
        if (response.statusCode() != 200) {
            response.body().close();
            throw new IOException("Open Icecat index answered " + response.statusCode());
        }
        return OpenFoodFactsClient.closingAfter(response.body(), Duration.ofHours(1));
    }
}
