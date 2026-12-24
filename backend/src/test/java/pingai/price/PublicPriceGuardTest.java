package pingai.price;

import java.util.stream.Collectors;
import java.util.stream.IntStream;

import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// No prices are imported here, so an allowed read answers 503; what matters is who gets that far.
@MigratedPostgres
class PublicPriceGuardTest extends FullStackTest {

    private static final String APP = "http://localhost:3000";
    private static final String CLOUDFLARE = "104.16.0.1";

    private static MockHttpServletRequestBuilder from(String visitor, MockHttpServletRequestBuilder request) {
        return request.header("X-Forwarded-For", CLOUDFLARE).header("CF-Connecting-IP", visitor).header("Origin", APP);
    }

    private static String keys(int count) {
        return IntStream.range(0, count).mapToObj(n -> "konzum:" + n).collect(Collectors.joining(","));
    }

    @Test
    void stopsOneVisitorAfterTheLimitAndNobodyElseBehindTheSameCloudflareAddress() throws Exception {
        for (int n = 0; n < PublicPriceGuard.MAX_PER_MINUTE; n++) {
            mvc.perform(from("192.0.2.1", get("/v1/search/version"))).andExpect(status().isOk());
        }

        // The page can read the refusal, since it carries the CORS header too.
        mvc.perform(from("192.0.2.1", get("/v1/search/version"))).andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(header().string("Access-Control-Allow-Origin", APP));

        mvc.perform(from("192.0.2.2", get("/v1/search/version"))).andExpect(status().isOk());
        mvc.perform(get("/v1/search/version")).andExpect(status().isOk());
    }

    @Test
    void letsOnlyTheWebAppsOwnPagesReadPrices() throws Exception {
        mvc.perform(options("/v1/basket-plans").header("Origin", APP).header("Access-Control-Request-Method", "POST")
                        .header("Access-Control-Request-Headers", "content-type"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", APP))
                .andExpect(header().doesNotExist("Access-Control-Allow-Credentials"))
                .andExpect(header().string("Access-Control-Max-Age", "7200"));

        mvc.perform(get("/v1/search/version").header("Origin", "https://example.com"))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));

        // The signed-in API stays closed to other origins, the web app's own included.
        mvc.perform(options("/api/users/me").header("Origin", APP).header("Access-Control-Request-Method", "GET"))
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
    }

    @Test
    void capsTheProductsAVisitorAsksForAtOnceButNotOurWebServer() throws Exception {
        mvc.perform(from("192.0.2.3", get("/v1/offers").param("keys", keys(11)))).andExpect(status().isBadRequest());
        mvc.perform(from("192.0.2.3", get("/v1/offers").param("keys", keys(10)))).andExpect(status().is(not(400)));

        mvc.perform(from("192.0.2.3", get("/v1/offers").param("keys", keys(100)).param("city", "Zagreb")))
                .andExpect(status().is(not(400)));
        mvc.perform(from("192.0.2.3", get("/v1/offers").param("keys", keys(101)).param("city", "Zagreb")))
                .andExpect(status().isBadRequest());

        mvc.perform(get("/v1/offers").param("keys", keys(300))).andExpect(status().is(not(400)));
    }
}
