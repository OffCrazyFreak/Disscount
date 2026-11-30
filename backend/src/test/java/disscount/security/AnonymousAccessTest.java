package disscount.security;

import disscount.support.FullStackTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/** Walks every mapped route, so a new controller method is refused to anonymous callers unless PublicRoutes lists it. */
class AnonymousAccessTest extends FullStackTest {

    // springdoc's own controllers; PublicApiDocsTest checks they are open and that reading them unlocks nothing.
    private static final List<String> API_DOCS = List.of("/api/v3/api-docs", "/api/swagger-ui");

    private static final List<RequestMethod> ANY_METHOD =
            List.of(RequestMethod.GET, RequestMethod.POST, RequestMethod.PUT, RequestMethod.PATCH, RequestMethod.DELETE);

    @Autowired @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping handlerMapping;

    @Test
    void everyRouteOutsidePublicRoutesIs401ForAnAnonymousCaller() throws Exception {
        Set<String> routes = protectedRoutes();
        List<String> open = new ArrayList<>();

        for (String route : routes) {
            String[] methodAndPattern = route.split(" ", 2);
            int status = mvc.perform(request(HttpMethod.valueOf(methodAndPattern[0]), concrete(methodAndPattern[1]))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{}"))
                    .andReturn().getResponse().getStatus();

            if (status != 401) {
                open.add(route + " answered " + status);
            }
        }

        assertThat(routes).as("the walk found the controllers").hasSizeGreaterThan(40);
        assertThat(open).as("routes an anonymous caller reached").isEmpty();
    }

    private Set<String> protectedRoutes() {
        Set<String> routes = new TreeSet<>();

        handlerMapping.getHandlerMethods().keySet().forEach(info -> methodsOf(info).forEach(method ->
                info.getPatternValues().stream()
                        .filter(pattern -> API_DOCS.stream().noneMatch(pattern::startsWith))
                        .filter(pattern -> !PublicRoutes.isPublic(HttpMethod.valueOf(method.name()), pattern))
                        .forEach(pattern -> routes.add(method + " " + pattern))));

        return routes;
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
