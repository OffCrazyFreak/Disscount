package pingai.price.search;

import java.util.List;
import java.util.Set;

/** A food ingredient in pet food, a toy or a wood finish can outrank the food on title alone. */
final class SearchCompatibility {

    private static final Set<String> FOOD = Set.of("meat-poultry", "fish-seafood", "dairy-eggs", "deli", "frozen",
            "oils-sauces-canned", "staples", "fruit-vegetables", "bakery", "ready-meals", "breakfast-spreads");
    private static final Set<String> OTHER_INTENT = Set.of("pse", "psa", "pas", "pseca", "pseci", "macke", "macku",
            "macja", "macji", "stence", "macice", "ljubimce", "dog", "cat", "igracka", "plisana", "bacve", "drvo");

    private SearchCompatibility() {}

    static String order(String text, SearchQuery query, Set<String> namedAisles, SearchNarrowing narrowing,
                        List<Object> arguments) {
        if (query.key() != null || namedAisles.isEmpty() || !FOOD.containsAll(namedAisles)
                || query.words().stream().anyMatch(OTHER_INTENT::contains)
                || !narrowing.aisles().isEmpty() || !narrowing.types().isEmpty() || !narrowing.brands().isEmpty()) {
            return "";
        }

        // Treat uncertain labels like unlabelled groceries. PET on a bottle refers to packaging.
        String exact = "";
        if (query.words().size() > 1) {
            exact = "when folded_name = ? then -1 ";
            arguments.add(String.join(" ", SearchFolding.words(SearchFolding.fold(text))));
        }

        return "case " + exact + "when type_sure and aisle_id in ('pets', 'toys-school-hobby', 'diy-garden-electrical')"
                + " then 1 else 0 end, ";
    }
}
