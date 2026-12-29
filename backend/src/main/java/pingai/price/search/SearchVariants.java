package pingai.price.search;

import java.util.List;
import java.util.Set;

/**
 * The special variants, such as gluten-free, that rank below plain products unless the query asks for them. The worker
 * keeps the list (worker/src/search/variants.ts) and stores the ones each product holds in prices.search_product.
 */
final class SearchVariants {

    // "bez secer" is asked only with "bez", so a search for plain sugar still pushes sugar-free products down.
    private static final Set<String> CONNECTORS = Set.of("bez", "free", "low");

    private static final int MIN_TYPED_LETTERS = 4;

    // Shops write these either way and a product can hold both, so asking for one asks for the other.
    private static final List<Set<String>> SAME = List.of(Set.of("bez glu", "glute"), Set.of("bez laktoz", "lactose free"),
            Set.of("bez secer", "sugar free", "sugarfree"));

    private final List<String> variants;

    SearchVariants(List<String> variants) {
        this.variants = List.copyOf(variants);
    }

    /** The variants the query does not ask for, which put a product holding any of them below the rest. */
    List<String> unasked(List<String> queryWords) {
        return variants.stream()
                .filter(variant -> spellings(variant).stream().noneMatch(spelling -> asks(queryWords, spelling)))
                .toList();
    }

    private static Set<String> spellings(String variant) {
        return SAME.stream().filter(same -> same.contains(variant)).findFirst().orElse(Set.of(variant));
    }

    private static boolean asks(List<String> queryWords, String variant) {
        List<String> parts = List.of(variant.split(" "));

        if (parts.stream().anyMatch(part -> CONNECTORS.contains(part) && !queryWords.contains(part))) return false;

        for (String part : parts) {
            if (CONNECTORS.contains(part)) continue;

            for (String word : queryWords) {
                if (word.startsWith(part) || (word.length() >= lettersToAsk(part) && part.startsWith(word))) return true;
            }
        }

        return false;
    }

    // "sugar" alone is plain sugar, so "sugarfree" is asked only from its "free" on.
    private static int lettersToAsk(String part) {
        return part.endsWith("free") ? part.length() - 3 : MIN_TYPED_LETTERS;
    }
}
