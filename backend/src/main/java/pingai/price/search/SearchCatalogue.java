package pingai.price.search;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * What a search reads besides the products, cached until the worker's next rebuild of the search table
 * (prices.search_state): the catalogue's words for the typo fix, the words that name each product type, and the special
 * variants products hold.
 */
@Component
class SearchCatalogue {

    /** The words and type names of one archive version. */
    record Snapshot(String version, SearchVocabulary vocabulary, Map<String, Set<String>> typesByWord,
                    Map<String, String> aisleByType, SearchVariants variants) {

        /**
         * Types a query names: by its whole text, else by the longest names of several words it holds, as "biljno mlijeko"
         * in "biljno mlijeko 1l", else by one of its words.
         */
        Set<String> typesFor(List<String> words, String folded) {
            Set<String> types = new HashSet<>(typesByWord.getOrDefault(folded, Set.of()));

            if (!types.isEmpty()) return types;

            String padded = " " + folded + " ";
            int longest = 0;

            for (Map.Entry<String, Set<String>> name : typesByWord.entrySet()) {
                int length = name.getKey().split(" ").length;

                if (length < 2 || length < longest || !padded.contains(" " + name.getKey() + " ")) continue;
                if (length > longest) types.clear();

                longest = length;
                types.addAll(name.getValue());
            }

            if (types.isEmpty()) {
                for (String word : words) types.addAll(typesByWord.getOrDefault(word, Set.of()));
            }

            return types;
        }

        Set<String> aislesOf(Set<String> types) {
            Set<String> aisles = new HashSet<>();

            for (String type : types) {
                if (aisleByType.containsKey(type)) aisles.add(aisleByType.get(type));
            }

            return aisles;
        }
    }

    private final JdbcTemplate jdbc;
    private final SearchSynonyms synonyms = SearchSynonyms.load();
    private volatile Snapshot snapshot;

    SearchCatalogue(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    SearchSynonyms synonyms() {
        return synonyms;
    }

    /** When the worker last rebuilt the search table, which changes whatever is cached from it. */
    static String rebuildVersion(JdbcTemplate jdbc) {
        // A restore empties prices, this table included, until the worker's next rebuild.
        return jdbc.queryForList("select max(rebuilt_at)::text from prices.search_state", String.class)
                .stream().filter(Objects::nonNull).findFirst().orElse("none");
    }

    /** Whether the results were prepared after the newest import and the newest change of product links or taxonomy. */
    static boolean areResultsPrepared(JdbcTemplate jdbc) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                """
                select coalesce((select max(rebuilt_at) from prices.search_state where results_prepared)
                    >= (select max(imported_at) from prices.archive_version), false)
                """, Boolean.class));
    }

    Snapshot current() {
        String version = rebuildVersion(jdbc);
        Snapshot current = snapshot;

        if (current != null && current.version().equals(version)) return current;

        return load(version);
    }

    // One request loads a new rebuild's words while the others wait, instead of each loading them.
    private synchronized Snapshot load(String version) {
        Snapshot current = snapshot;

        if (current != null && current.version().equals(version)) return current;

        Map<String, String> aisleByType = new HashMap<>();
        Map<String, Set<String>> typesByWord = typesByWord(aisleByType);
        Snapshot loaded = new Snapshot(version, new SearchVocabulary(words()), typesByWord, aisleByType,
                new SearchVariants(jdbc.queryForList(
                        "select variant from prices.search_variant order by variant", String.class)));
        snapshot = loaded;

        return loaded;
    }

    private Map<String, Integer> words() {
        Map<String, Integer> words = new HashMap<>();

        jdbc.query("select word, products from prices.search_word",
                rs -> { words.put(rs.getString("word"), rs.getInt("products")); });

        return words;
    }

    // Each type's name and its own terms, folded; a term of one word or the whole name of several.
    private Map<String, Set<String>> typesByWord(Map<String, String> aisleByType) {
        Map<String, Set<String>> types = new HashMap<>();

        jdbc.query("select id, aisle_id, name_hr, terms_hr from catalogue.product_type", rs -> {
            String id = rs.getString("id");
            aisleByType.put(id, rs.getString("aisle_id"));
            List<String> names = new ArrayList<>(List.of((String[]) rs.getArray("terms_hr").getArray()));
            names.add(rs.getString("name_hr"));

            for (String name : names) {
                types.computeIfAbsent(String.join(" ", SearchFolding.words(SearchFolding.fold(name))),
                        word -> new HashSet<>()).add(id);
            }
        });

        return types;
    }
}
