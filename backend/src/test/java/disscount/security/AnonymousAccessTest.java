package disscount.security;

import disscount.support.FullStackTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/** Walks every mapped route, so a new controller method is refused to anonymous callers unless PublicRoutes lists it. */
class AnonymousAccessTest extends FullStackTest {

    // springdoc's own controllers; PublicApiDocsTest checks they are open and that reading them unlocks nothing.
    private static final List<String> API_DOCS = List.of("/api/v3/api-docs", "/api/swagger-ui");

    // Two under the 56 walked on 2026-11-30, so losing any controller of three or more routes fails the walk.
    private static final int MIN_PROTECTED_ROUTES = 54;

    private static final List<RequestMethod> ANY_METHOD =
            List.of(RequestMethod.GET, RequestMethod.POST, RequestMethod.PUT, RequestMethod.PATCH, RequestMethod.DELETE);

    // The chain's own matchers, so the walk skips exactly the requests SecurityConfig lets through without a token.
    private static final List<RequestMatcher> PUBLIC = Stream.concat(
                    Arrays.stream(PublicRoutes.openMatchers()), Stream.of(PublicRoutes.sharedListMatcher()))
            .toList();

    @Autowired @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping handlerMapping;
    @Autowired WebApplicationContext webContext;

    @Test
    void everyRouteOutsidePublicRoutesIs401ForAnAnonymousCaller() throws Exception {
        Map<String, MockHttpServletRequestBuilder> routes = protectedRoutes();
        List<String> open = new ArrayList<>();

        for (Map.Entry<String, MockHttpServletRequestBuilder> route : routes.entrySet()) {
            int status = mvc.perform(route.getValue()).andReturn().getResponse().getStatus();

            if (status != 401) {
                open.add(route.getKey() + " answered " + status);
            }
        }

        assertThat(routes.keySet()).as("the walk found every controller").hasSizeGreaterThanOrEqualTo(MIN_PROTECTED_ROUTES);
        assertThat(open).as("routes an anonymous caller reached").isEmpty();
    }

    private Map<String, MockHttpServletRequestBuilder> protectedRoutes() {
        Map<String, MockHttpServletRequestBuilder> routes = new TreeMap<>();

        handlerMapping.getHandlerMethods().keySet().forEach(info -> methodsOf(info).forEach(method ->
                info.getPatternValues().stream()
                        .filter(pattern -> API_DOCS.stream().noneMatch(pattern::startsWith))
                        .forEach(pattern -> {
                            MockHttpServletRequestBuilder request = request(HttpMethod.valueOf(method.name()), concrete(pattern))
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content("{}");

                            if (!isPublic(request)) {
                                routes.put(method + " " + pattern, request);
                            }
                        })));

        return routes;
    }

    private boolean isPublic(MockHttpServletRequestBuilder request) {
        MockHttpServletRequest built = request.buildRequest(webContext.getServletContext());
        return PUBLIC.stream().anyMatch(matcher -> matcher.matches(built));
    }

    private static Stream<RequestMethod> methodsOf(RequestMappingInfo info) {
        Set<RequestMethod> methods = info.getMethodsCondition().getMethods();
        return methods.isEmpty() ? ANY_METHOD.stream() : methods.stream();
    }

    // A UUID fits every variable: the shared list routes only match one, and security runs before any binding.
    private static String concrete(String pattern) {
        return pattern.replaceAll("\\{[^}]+}", UUID.randomUUID().toString());
    }
}
