package pingai.price.search;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import pingai.price.SearchRebuild;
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
                    Map<String, String> aisleByType, SearchVariants variants, Map<String, List<String>> brands) {

        /**
         * Type names in a query: its whole text, else the longest names of several words it holds, as "biljno mlijeko"
         * in "biljno mlijeko 1l", else those of its words that are one.
         */
        Set<String> typeNamesIn(List<String> words, String folded) {
            if (typesByWord.containsKey(folded)) return Set.of(folded);

            String padded = " " + folded + " ";
            Set<String> phrases = new HashSet<>();
            int longest = 2;

            for (String name : typesByWord.keySet()) {
                int length = name.split(" ").length;

                if (length < longest || !padded.contains(" " + name + " ")) continue;
                if (length > longest) phrases.clear();

                longest = length;
                phrases.add(name);
            }

            return phrases.isEmpty()
                    ? words.stream().filter(typesByWord::containsKey).collect(Collectors.toSet())
                    : phrases;
        }

        Set<String> typesNamed(Set<String> names) {
            return names.stream().flatMap(name -> typesByWord.get(name).stream()).collect(Collectors.toSet());
        }

        /** Types with one of the names inside a term: "grašak" is fresh peas, but canned goods hold "grašak konzerva". */
        Set<String> typesMentioning(Set<String> names) {
            Set<String> types = new HashSet<>();

            typesByWord.forEach((term, named) -> {
                if (names.stream().anyMatch(name -> (" " + term + " ").contains(" " + name + " "))) types.addAll(named);
            });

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

    private static final int KNOWN_BRAND_PRODUCTS = 10;

    private final JdbcTemplate jdbc;
    private final SearchSynonyms synonyms = SearchSynonyms.load();
    private volatile Snapshot snapshot;

    SearchCatalogue(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    SearchSynonyms synonyms() {
        return synonyms;
    }

    Snapshot current() {
        String version = SearchRebuild.version(jdbc);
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
                        "select variant from prices.search_variant where variant not like '@%' order by variant", String.class)), brands());
        snapshot = loaded;

        return loaded;
    }

    // Every spelling of each brand with enough products that shoppers know it: "DR.OETKER" and "Dr. Oetker" are one.
    private Map<String, List<String>> brands() {
        Map<String, List<String>> spellings = new HashMap<>();
        Map<String, Integer> products = new HashMap<>();

        jdbc.query("select brand, count(*) as products from prices.search_product where brand is not null group by brand",
                rs -> {
                    String folded = String.join(" ", SearchFolding.words(SearchFolding.fold(rs.getString("brand"))));
                    spellings.computeIfAbsent(folded, brand -> new ArrayList<>()).add(rs.getString("brand"));
                    products.merge(folded, rs.getInt("products"), Integer::sum);
                });
        spellings.keySet().removeIf(brand -> products.get(brand) < KNOWN_BRAND_PRODUCTS);

        return spellings;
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
