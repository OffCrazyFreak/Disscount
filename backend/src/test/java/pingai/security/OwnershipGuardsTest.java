package pingai.security;

import pingai.support.FullStackTest;
import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.Advised;
import org.springframework.aop.support.AopUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.core.Ordered;
import org.springframework.security.authorization.method.AuthorizationInterceptorsOrder;
import org.springframework.stereotype.Service;

import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.Parameter;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/** A by-id method without a guard would still lean on its scoped query alone, which is what #429 R6 ends. */
class OwnershipGuardsTest extends FullStackTest {

    private static final Map<String, String> GUARD_BY_FEATURE = Map.of(
            "pingai.digitalcard", "@digitalCardGuard.",
            "pingai.shoppinglist", "@shoppingListGuard.",
            "pingai.watchlist", "@watchlistGuard.");

    /** The caller's own id, which the guard checks the resource against, is not a resource id. */
    private static final Set<String> CALLER_PARAMETERS = Set.of("userId", "ownerId");

    private static final Pattern GUARD_CALL = Pattern.compile("@(\\w+)\\.(\\w+)\\(([^)]*)\\)");

    @Autowired ApplicationContext context;

    @Test
    void everyByIdMethodOfAnOwnerScopedServiceNamesItsFeaturesGuard() {
        List<String> guarded = ownerScopedServices()
                .flatMap(service -> byIdMethods(AopUtils.getTargetClass(service)))
                .peek(method -> assertThat(guardExpression(method))
                        .as(method.toString())
                        .startsWith(GUARD_BY_FEATURE.get(featureOf(method.getDeclaringClass()))))
                .peek(this::assertTheGuardGetsItsIdsInPlace)
                .map(method -> method.getDeclaringClass().getSimpleName() + "." + method.getName())
                .sorted()
                .toList();

        assertThat(guarded).containsExactly(
                "DigitalCardPhotoService.currentSha256",
                "DigitalCardPhotoService.delete",
                "DigitalCardPhotoService.open",
                "DigitalCardPhotoService.upload",
                "DigitalCardService.delete",
                "DigitalCardService.get",
                "DigitalCardService.setArchived",
                "DigitalCardService.setPinned",
                "DigitalCardService.upsert",
                "ShoppingListCopyService.copy",
                "ShoppingListItemService.addItemToShoppingList",
                "ShoppingListItemService.deleteShoppingListItem",
                "ShoppingListItemService.patchShoppingListItem",
                "ShoppingListItemService.saveShoppingListItem",
                "ShoppingListService.deleteShoppingList",
                "ShoppingListService.findVisible",
                "ShoppingListService.getShoppingListById",
                "ShoppingListService.patchShoppingList",
                "ShoppingListService.saveShoppingList",
                "WatchlistItemService.removeFromWatchlist",
                "WatchlistItemService.saveWatchlistItem");
    }

    /** An annotation without the @PreAuthorize interceptor would read as protected and check nothing. */
    @Test
    void methodSecurityWrapsEveryServiceWithAByIdMethod() {
        List<Object> services = ownerScopedServices()
                .filter(service -> byIdMethods(AopUtils.getTargetClass(service)).findAny().isPresent())
                .toList();

        assertThat(services)
                .hasSize(6)
                .allSatisfy(service -> assertThat(service).isInstanceOf(Advised.class))
                .allSatisfy(service -> assertThat(((Advised) service).getAdvisors())
                        .anyMatch(advisor -> advisor instanceof Ordered ordered
                                && ordered.getOrder() == AuthorizationInterceptorsOrder.PRE_AUTHORIZE.getOrder()));
    }

    private Stream<Object> ownerScopedServices() {
        return context.getBeansWithAnnotation(Service.class).values().stream()
                .filter(service -> GUARD_BY_FEATURE.containsKey(featureOf(AopUtils.getTargetClass(service))));
    }

    /** "pingai.digitalcard" for a class in pingai.digitalcard or any of its topic folders. */
    private static String featureOf(Class<?> type) {
        String[] segments = type.getPackageName().split("\\.");
        return segments[0] + "." + segments[1];
    }

    private static Stream<Method> byIdMethods(Class<?> serviceClass) {
        return Arrays.stream(serviceClass.getDeclaredMethods())
                .filter(method -> Modifier.isPublic(method.getModifiers()))
                .filter(method -> Arrays.stream(method.getParameters()).anyMatch(OwnershipGuardsTest::isResourceId));
    }

    private static boolean isResourceId(Parameter parameter) {
        return parameter.getType() == UUID.class && !CALLER_PARAMETERS.contains(parameter.getName());
    }

    /**
     * The expression is one guard call, and each argument lands where the guard's own parameter expects it: the caller
     * where it takes the caller, and the method's first resource id where it takes the resource. The first id is the
     * resource the guard vouches for; a later one, such as an item id, is looked up inside it.
     */
    private void assertTheGuardGetsItsIdsInPlace(Method method) {
        Matcher call = GUARD_CALL.matcher(guardExpression(method));
        assertThat(call.matches()).as(method + " is a single guard call").isTrue();

        List<String> arguments = Arrays.stream(call.group(3).split(",")).map(String::strip).toList();
        Method guardMethod = guardMethod(call.group(1), call.group(2), arguments.size());

        for (int i = 0; i < arguments.size(); i++) {
            String expected = CALLER_PARAMETERS.contains(guardMethod.getParameters()[i].getName())
                    ? "#" + callerParameter(method)
                    : "#" + firstResourceId(method);

            assertThat(arguments.get(i)).as(method + " argument " + (i + 1)).isEqualTo(expected);
        }
    }

    private Method guardMethod(String beanName, String methodName, int argumentCount) {
        return Arrays.stream(AopUtils.getTargetClass(context.getBean(beanName)).getMethods())
                .filter(candidate -> candidate.getName().equals(methodName))
                .filter(candidate -> candidate.getParameterCount() == argumentCount)
                .findFirst()
                .orElseThrow();
    }

    private static String callerParameter(Method method) {
        return Arrays.stream(method.getParameters())
                .map(Parameter::getName)
                .filter(CALLER_PARAMETERS::contains)
                .findFirst()
                .orElseThrow();
    }

    private static String firstResourceId(Method method) {
        return Arrays.stream(method.getParameters())
                .filter(OwnershipGuardsTest::isResourceId)
                .map(Parameter::getName)
                .findFirst()
                .orElseThrow();
    }

    private static String guardExpression(Method method) {
        PreAuthorize preAuthorize = method.getAnnotation(PreAuthorize.class);
        return preAuthorize == null ? "" : preAuthorize.value();
    }
}
