package pingai.price.search;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

/** Reviewed query rewrites, literals and full-text alternatives from resources/search/synonyms.tsv. */
final class SearchSynonyms {

    private enum SynonymMode { REPLACE, STANDALONE, LITERAL }

    record QueryWord(String text, boolean reviewed, boolean literal, List<String> retailer, int length) {
        boolean alias() {
            return !retailer.isEmpty();
        }
    }

    private record Rule(List<String> from, List<String> to, SynonymMode mode, boolean keepOriginal) {
        boolean matches(List<String> query, int at) {
            int end = at + from.size();
            return end <= query.size() && query.subList(at, end).equals(from);
        }
    }

    private final Map<String, List<Rule>> rules = new HashMap<>();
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

        Comparator<Rule> longestFirst = Comparator.comparingInt((Rule rule) -> rule.from().size()).reversed();
        synonyms.rules.values().forEach(matches -> matches.sort(longestFirst));
        return synonyms;
    }

    private void add(String line) {
        String[] parts = line.split("\t", -1);
        List<String> from = foldedWords(parts[0]);

        if (parts.length == 2) {
            words.put(from.getFirst(), Arrays.stream(parts[1].split("\\|"))
                    .map(word -> String.join(" ", foldedWords(word))).toList());
            return;
        }

        SynonymMode mode = SynonymMode.valueOf(parts[2]);
        boolean correction = parts.length == 4 && parts[3].equals("CORRECTION") && mode == SynonymMode.REPLACE;
        if (parts.length != 3 && !correction) throw new IllegalArgumentException("Invalid synonym rule: " + line);

        Rule rule = new Rule(from, foldedWords(parts[1]), mode, !correction);
        rules.computeIfAbsent(from.getFirst(), word -> new ArrayList<>()).add(rule);
    }

    private static List<String> foldedWords(String text) {
        return SearchFolding.words(SearchFolding.fold(text));
    }

    List<QueryWord> rewrite(List<String> query, Predicate<String> isSize) {
        List<QueryWord> result = new ArrayList<>();
        long nonSizeWords = query.stream().filter(word -> !isSize.test(word)).count();

        for (int at = 0; at < query.size();) {
            String word = query.get(at);
            int start = at;
            Rule rule = rules.getOrDefault(word, List.of()).stream()
                    .filter(candidate -> candidate.matches(query, start)).findFirst().orElse(null);

            if (rule == null) {
                // A word listed with alternatives is a real one, so the typo fix leaves it alone.
                result.add(new QueryWord(word, words.containsKey(word), false, List.of(), 1));
                at++;
                continue;
            }

            boolean literal = rule.mode() == SynonymMode.LITERAL
                    || (rule.mode() == SynonymMode.STANDALONE && nonSizeWords > rule.from().size());

            List<String> matched = literal ? rule.from() : rule.to();
            boolean alias = rule.mode() == SynonymMode.REPLACE && rule.keepOriginal();
            for (int i = 0; i < matched.size(); i++) {
                List<String> retailer = alias && i == 0 ? rule.from() : List.of();
                result.add(new QueryWord(matched.get(i), true, literal, retailer, matched.size()));
            }
            at += rule.from().size();
        }

        return result;
    }

    List<String> alternatives(String word) {
        return words.getOrDefault(word, List.of());
    }
}
