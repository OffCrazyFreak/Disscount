package pingai.price;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

/** The hand-kept special variants (resources/search/variants.txt), such as gluten-free, that rank below plain products. */
final class SearchVariants {

    private static final Pattern FOLDED = Pattern.compile("[a-z]+( [a-z]+)*");

    // "bez secer" is asked only with "bez", so a search for plain sugar still pushes sugar-free products down.
    private static final Set<String> CONNECTORS = Set.of("bez", "free", "low");

    private static final int MIN_TYPED_LETTERS = 4;

    private final List<String> variants;

    private SearchVariants(List<String> variants) {
        this.variants = variants;
    }

    static SearchVariants load() {
        try (var stream = SearchVariants.class.getResourceAsStream("/search/variants.txt");
                var reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            List<String> variants = reader.lines().map(String::strip)
                    .filter(line -> !line.isEmpty() && !line.startsWith("#")).toList();

            for (String variant : variants) {
                if (!FOLDED.matcher(variant).matches()) throw new IllegalStateException("Not folded: " + variant);
            }

            return new SearchVariants(variants);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** A PostgreSQL regular expression for a folded name with a variant the query does not ask for, if any is left. */
    Optional<String> unasked(List<String> queryWords) {
        List<String> unasked = variants.stream().filter(variant -> !asks(queryWords, variant)).toList();

        if (unasked.isEmpty()) return Optional.empty();

        return Optional.of("\\m(" + String.join("|", unasked) + ")");
    }

    private static boolean asks(List<String> queryWords, String variant) {
        String[] parts = variant.split(" ");

        if (CONNECTORS.contains(parts[0]) && !queryWords.contains(parts[0])) return false;

        for (String part : parts) {
            if (CONNECTORS.contains(part)) continue;

            for (String word : queryWords) {
                if (word.startsWith(part) || (word.length() >= MIN_TYPED_LETTERS && part.startsWith(word))) return true;
            }
        }

        return false;
    }
}
