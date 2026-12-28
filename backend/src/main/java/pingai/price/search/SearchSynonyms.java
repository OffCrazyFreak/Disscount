package pingai.price.search;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** The hand-kept synonym list (resources/search/synonyms.tsv): a query phrase becomes another, a word gains others. */
final class SearchSynonyms {

    private final Map<String, String> phrases = new HashMap<>();
    private final Map<String, List<String>> words = new HashMap<>();

    private SearchSynonyms() {}

    static SearchSynonyms load() {
        SearchSynonyms synonyms = new SearchSynonyms();

        try (var stream = SearchSynonyms.class.getResourceAsStream("/search/synonyms.tsv");
                var reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            reader.lines().filter(line -> !line.isBlank() && !line.startsWith("#")).forEach(synonyms::add);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }

        return synonyms;
    }

    private void add(String line) {
        String[] parts = line.split("\t");
        String from = String.join(" ", SearchFolding.words(SearchFolding.fold(parts[0])));
        List<String> to = List.of(parts[1].split("\\|"));

        List<String> folded = to.stream().map(word -> String.join(" ", SearchFolding.words(SearchFolding.fold(word))))
                .toList();

        // A word that stands for several words is a phrase rule, since a full-text alternative is one word.
        if (from.contains(" ") || folded.getFirst().contains(" ")) phrases.put(from, folded.getFirst());
        else words.put(from, folded);
    }

    /** The folded query with each known phrase replaced. */
    String replacePhrases(String folded) {
        String text = " " + folded + " ";

        for (Map.Entry<String, String> phrase : phrases.entrySet()) {
            text = text.replace(" " + phrase.getKey() + " ", " " + phrase.getValue() + " ");
        }

        return text.strip();
    }

    List<String> alternatives(String word) {
        return words.getOrDefault(word, List.of());
    }
}
