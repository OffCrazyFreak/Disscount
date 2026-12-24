package pingai.security;

import java.net.URI;
import java.time.Duration;
import java.util.List;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.filter.CorsFilter;

/**
 * Lets the web app's own pages read prices from the API's address, without cookies. Every other site is refused, and
 * the signed-in API answers other origins as if this filter were not there.
 */
class PriceCorsFilter extends CorsFilter {

    // The longest Chrome keeps one; it asks again after 2 hours whatever we say.
    private static final Duration PREFLIGHT_LIFETIME = Duration.ofHours(2);

    PriceCorsFilter(URI app) {
        super(request -> onlyFrom(app));
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith("/v1/");
    }

    private static CorsConfiguration onlyFrom(URI app) {
        String port = app.getPort() == -1 ? "" : ":" + app.getPort();

        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(List.of(app.getScheme() + "://" + app.getHost() + port));
        configuration.setAllowedMethods(List.of("GET", "POST"));
        configuration.setAllowedHeaders(List.of("Content-Type", "Accept-Language"));
        configuration.setExposedHeaders(List.of("Retry-After"));
        configuration.setMaxAge(PREFLIGHT_LIFETIME);

        return configuration;
    }
}
