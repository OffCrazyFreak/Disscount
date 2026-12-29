package pingai.config;

import pingai.productimage.openfoodfacts.OpenFoodFactsClient;
import org.hamcrest.Matcher;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static pingai.config.OpenApiConfig.ACCOUNT_PIN;
import static pingai.config.OpenApiConfig.SESSION_COOKIE;
import static pingai.config.OpenApiConfig.WEB_CLIENT;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.endsWith;
import static org.hamcrest.Matchers.anyOf;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.matchesRegex;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Boots from main's resources with no profile, as dev and production do, because the test application.properties
 * replaces main's. Only the variables production sets and an H2 database are filled in here.
 */
@SpringBootTest(properties = {
        "spring.config.location=file:src/main/resources/",
        // This test skips the test application.properties, so it needs its own opt-out from backend/.env.
        "springdotenv.enabled=false",
        "SPRING_DATASOURCE_URL=jdbc:h2:mem:api-docs;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "SPRING_DATASOURCE_USERNAME=sa",
        "SPRING_DATASOURCE_PASSWORD=",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.hikari.data-source-properties.logServerErrorDetail=",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "BETTER_AUTH_JWKS_URI=http://localhost:3000/api/auth/jwks",
        "BETTER_AUTH_ISSUER=http://localhost:3000",
        "product-images.jobs.enabled=false"
})
@AutoConfigureMockMvc
class PublicApiDocsTest {

    private static final String API_DOCS = "/api/v3/api-docs";
    private static final String SWAGGER_UI = "/api/swagger-ui/index.html";
    private static final Matcher<Iterable<? extends String>> SIGNED_IN = containsInAnyOrder(WEB_CLIENT, ACCOUNT_PIN, SESSION_COOKIE);

    @Autowired MockMvc mvc;

    // Never reach the network from a test.
    @MockitoBean OpenFoodFactsClient openFoodFacts;

    @Test
    void theApiDescriptionIsServedToAnyone() throws Exception {
        mvc.perform(get(API_DOCS))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.info.title").value("PingAI API"));
    }

    @Test
    void swaggerUiIsServedToAnyoneUnderApi() throws Exception {
        mvc.perform(get("/api/swagger-ui.html"))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string(HttpHeaders.LOCATION, endsWith(SWAGGER_UI)));
        mvc.perform(get(SWAGGER_UI)).andExpect(status().isOk());
        mvc.perform(get(API_DOCS + "/swagger-config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").value(API_DOCS));
    }

    // regression: Swagger UI reads ?url= and ?configUrl= only with queryConfigEnabled, so no link loads a foreign spec.
    @Test
    void swaggerUiIgnoresASpecNamedInTheQuery() throws Exception {
        String evilSpec = "https://evil.example/spec.json";

        String configUrlLine = "(?s).*\"configUrl\"\\s*:\\s*\"" + API_DOCS + "/swagger-config\".*";

        mvc.perform(get("/api/swagger-ui/swagger-initializer.js")
                        .queryParam("url", evilSpec)
                        .queryParam("configUrl", evilSpec))
                .andExpect(status().isOk())
                .andExpect(content().string(matchesRegex(configUrlLine)))
                .andExpect(content().string(not(containsString("evil.example"))))
                .andExpect(content().string(not(containsString("queryConfigEnabled"))));

        mvc.perform(get(API_DOCS + "/swagger-config")
                        .queryParam("url", evilSpec)
                        .queryParam("configUrl", evilSpec))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").value(API_DOCS))
                .andExpect(jsonPath("$.configUrl").value(API_DOCS + "/swagger-config"));
    }

    @Test
    void theOldRootPathsAreNoLongerPublic() throws Exception {
        mvc.perform(get("/v3/api-docs")).andExpect(status().isUnauthorized());
        mvc.perform(get("/swagger-ui/index.html")).andExpect(status().isUnauthorized());
    }

    @Test
    void theDescriptionListsOnlyApiRoutesAndNamesNoHost() throws Exception {
        // /v1 is the price API the Next server calls today and api.pingai.eu exposes in plan #774 step 7.
        mvc.perform(get(API_DOCS))
                .andExpect(jsonPath("$.paths.keys()", everyItem(anyOf(startsWith("/api/"), startsWith("/v1/")))))
                .andExpect(jsonPath("$.paths['/actuator/health']").doesNotExist())
                .andExpect(jsonPath("$.servers[0].url").value("/"))
                .andExpect(jsonPath("$.servers.length()").value(1));
    }

    @Test
    void theDescriptionAsksForWhatTheProxyChecksAndNoBearerToken() throws Exception {
        mvc.perform(get(API_DOCS))
                .andExpect(jsonPath("$.components.securitySchemes.length()").value(3))
                .andExpect(jsonPath("$.components.securitySchemes.webClient.in").value("header"))
                .andExpect(jsonPath("$.components.securitySchemes.webClient.name").value("X-Pingai-Client"))
                .andExpect(jsonPath("$.components.securitySchemes.accountPin.name").value("X-Pingai-User"))
                .andExpect(jsonPath("$.components.securitySchemes.sessionCookie.in").value("cookie"))
                .andExpect(jsonPath("$.components.securitySchemes.sessionCookie.name")
                        .value("__Host-better-auth.session_token"))
                // A global requirement would apply to every operation, so each one carries its own.
                .andExpect(jsonPath("$.security").doesNotExist());
    }

    @Test
    void aPublicRouteTakesTheClientHeaderAloneAndAnAccountRouteNeedsTheSession() throws Exception {
        mvc.perform(get(API_DOCS))
                .andExpect(jsonPath("$.paths['/api/contact'].post.security.length()").value(2))
                .andExpect(jsonPath("$.paths['/api/contact'].post.security[0].keys()", contains(WEB_CLIENT)))
                .andExpect(jsonPath("$.paths['/api/contact'].post.security[1].keys()", SIGNED_IN))
                .andExpect(jsonPath("$.paths['/api/shopping-lists/{id}'].get.security[0].keys()", contains(WEB_CLIENT)))
                .andExpect(jsonPath("$.paths['/api/users/me'].get.security.length()").value(1))
                .andExpect(jsonPath("$.paths['/api/users/me'].get.security[0].keys()", SIGNED_IN))
                // Literal, so it is not the public by-id list route its pattern {id} would match in a request.
                .andExpect(jsonPath("$.paths['/api/shopping-lists/me'].get.security.length()").value(1))
                .andExpect(jsonPath("$.paths['/api/products/{ean}/images'].post.security.length()").value(1));
    }

    @Test
    void readingTheDocsUnlocksNoRoute() throws Exception {
        mvc.perform(get("/api/users/me")).andExpect(status().isUnauthorized());
        mvc.perform(post(API_DOCS)).andExpect(status().isUnauthorized());
    }
}
