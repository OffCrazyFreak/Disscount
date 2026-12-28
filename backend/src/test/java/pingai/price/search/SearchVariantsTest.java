package pingai.price.search;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class SearchVariantsTest {

    // The worker's list (worker/src/search/variants.ts), as the search table holds it.
    private final SearchVariants variants = new SearchVariants(List.of("bez glu", "glute", "protein", "vegan",
            "bez laktoz", "lactose free", "sugar free", "sugarfree", "keto", "low carb", "bez secer"));

    @Test
    void pushesDownEveryVariantForAPlainQuery() {
        assertThat(variants.unasked(List.of("kruh", "kruhovi"))).contains("bez glu", "protein", "vegan");
    }

    @Test
    void keepsTheVariantsTheQueryAsksForByAnyWordStart() {
        assertThat(variants.unasked(List.of("kruh", "bez", "glutena")))
                .doesNotContain("bez glu", "glute").contains("protein", "bez laktoz");
        assertThat(variants.unasked(List.of("prot"))).doesNotContain("protein");
    }

    @Test
    void asksForAConnectedVariantOnlyWithItsConnector() {
        assertThat(variants.unasked(List.of("secer"))).contains("bez secer");
        assertThat(variants.unasked(List.of("glukoza"))).contains("bez glu", "glute");
        assertThat(variants.unasked(List.of("bez", "secera"))).doesNotContain("bez secer");
        assertThat(variants.unasked(List.of("ket"))).contains("keto");
        assertThat(variants.unasked(List.of("sugar"))).contains("bez secer", "sugar free", "sugarfree");
        assertThat(variants.unasked(List.of("lactose"))).contains("bez laktoz", "lactose free");
        assertThat(variants.unasked(List.of("sugarfree"))).doesNotContain("bez secer", "sugar free", "sugarfree");
    }

    @Test
    void takesEitherSpellingOfAVariantForBoth() {
        assertThat(variants.unasked(List.of("gluten", "free"))).doesNotContain("bez glu", "glute").contains("bez secer");
        assertThat(variants.unasked(List.of("bez", "laktoze"))).doesNotContain("bez laktoz", "lactose free");
    }

    @Test
    void neverTakesAConnectorOrAShortWordForAnAsk() {
        assertThat(variants.unasked(List.of("bez", "lo"))).contains("bez glu", "bez laktoz", "low carb");
    }
}
