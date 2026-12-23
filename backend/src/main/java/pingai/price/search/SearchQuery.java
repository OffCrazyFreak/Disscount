package pingai.price.search;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;

import pingai.shared.CanonicalBarcode;

/**
 * A search text read once: its folded form, its words after the typo fix, and the full-text queries built from them:
 * every word as written, every word with the last one as a prefix (the user may still be typing it), and any word.
 */
record SearchQuery(String key, String folded, List<String> words, String allExact, String allWords, String anyWord) {

    // A single letter would match most of the catalogue by prefix.
    private static final int MIN_LETTERS = 2;

    // A barcode, or a chain code key such as konzum:123, is looked up as a product key first.
    private static final Pattern KEY = Pattern.compile("^(\\d{8,50}|[a-z0-9_-]+:\\S{1,64})$");

    /** dictionary answers which of the words the Croatian dictionary knows; those are never taken for typos. */
    static SearchQuery parse(String text, SearchVocabulary vocabulary, SearchSynonyms synonyms,
                             Function<List<String>, Set<String>> dictionary) {
        String trimmed = text.strip();
        String key = KEY.matcher(trimmed).matches() ? CanonicalBarcode.of(trimmed) : null;
        String folded = synonyms.replacePhrases(String.join(" ", SearchFolding.words(SearchFolding.fold(trimmed))));
        List<String> raw = SearchFolding.words(folded);
        Set<String> known = raw.isEmpty() ? Set.of() : dictionary.apply(raw);
        List<String> words = new ArrayList<>();

        for (int i = 0; i < raw.size(); i++) {
            String word = raw.get(i);
            words.add(known.contains(word) ? word : vocabulary.correct(word, i == raw.size() - 1));
        }

        return new SearchQuery(key, String.join(" ", words), words, tsQuery(words, synonyms, " & ", false),
                tsQuery(words, synonyms, " & ", true), tsQuery(words, synonyms, " | ", true));
    }

    boolean isEmpty() {
        return key == null && String.join("", words).length() < MIN_LETTERS;
    }

    // Words hold only a to z and 0 to 9, so they are safe inside to_tsquery.
    private static String tsQuery(List<String> words, SearchSynonyms synonyms, String operator, boolean prefixLast) {
        List<String> terms = new ArrayList<>();

        for (int i = 0; i < words.size(); i++) {
            String suffix = prefixLast && i == words.size() - 1 ? ":*" : "";
            List<String> forms = new ArrayList<>(List.of(words.get(i)));

            forms.addAll(synonyms.alternatives(words.get(i)));
            terms.add("(" + String.join(" | ", forms.stream().map(form -> form + suffix).toList()) + ")");
        }

        return String.join(operator, terms);
    }
}
