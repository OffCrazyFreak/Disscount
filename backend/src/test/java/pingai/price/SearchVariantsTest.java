package pingai.price;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class SearchVariantsTest {

    private final SearchVariants variants = SearchVariants.load();

    @Test
    void pushesDownEveryVariantForAPlainQuery() {
        assertThat(variants.unasked(List.of("kruh", "kruhovi"))).hasValueSatisfying(pattern -> {
            assertThat(pattern).startsWith("\\m(").contains("bez glu", "protein", "vegan");
        });
    }

    @Test
    void keepsTheVariantsTheQueryAsksForByAnyWordStart() {
        String pattern = variants.unasked(List.of("kruh", "bez", "glutena")).orElseThrow();

        assertThat(pattern).doesNotContain("bez glu", "gluten").contains("protein", "bez laktoz");
        assertThat(variants.unasked(List.of("prot"))).hasValueSatisfying(p -> assertThat(p).doesNotContain("protein"));
    }

    @Test
    void neverTakesAConnectorOrAShortWordForAnAsk() {
        assertThat(variants.unasked(List.of("bez", "lo"))).hasValueSatisfying(pattern -> {
            assertThat(pattern).contains("bez glu", "bez laktoz", "low carb");
        });
    }
}
