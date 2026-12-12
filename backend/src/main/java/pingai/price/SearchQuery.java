package pingai.price;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

import pingai.shared.CanonicalBarcode;

/** A search text read once: its folded form, its words after the typo fix and the two full-text queries built from them. */
record SearchQuery(String key, String folded, List<String> words, String allWords, String anyWord) {

    // A barcode, or a chain code key such as konzum:123, is looked up as a product key first.
    private static final int MIN_LETTERS = 2;

    private static final Pattern KEY = Pattern.compile("^(\\d{8,50}|[a-z0-9_-]+:\\S{1,64})$");

    static SearchQuery parse(String text, SearchVocabulary vocabulary, SearchSynonyms synonyms) {
        String trimmed = text.strip();
        String key = KEY.matcher(trimmed).matches() ? CanonicalBarcode.of(trimmed) : null;
        String folded = synonyms.replacePhrases(String.join(" ", SearchFolding.words(SearchFolding.fold(trimmed))));
        List<String> raw = SearchFolding.words(folded);
        List<String> words = new ArrayList<>();

        for (int i = 0; i < raw.size(); i++) {
            words.add(vocabulary.correct(raw.get(i), i == raw.size() - 1));
        }

        return new SearchQuery(key, String.join(" ", words), words, tsQuery(words, synonyms, " & "),
                tsQuery(words, synonyms, " | "));
    }

    // A single letter would match most of the catalogue by prefix.
    boolean isEmpty() {
        return key == null && String.join("", words).length() < MIN_LETTERS;
    }

    // The last word matches as a prefix, as the user may still be typing it. Words hold only a to z and 0 to 9.
    private static String tsQuery(List<String> words, SearchSynonyms synonyms, String operator) {
        List<String> terms = new ArrayList<>();

        for (int i = 0; i < words.size(); i++) {
            String suffix = i == words.size() - 1 ? ":*" : "";
            List<String> forms = new ArrayList<>(List.of(words.get(i)));

            forms.addAll(synonyms.alternatives(words.get(i)));
            terms.add("(" + String.join(" | ", forms.stream().map(form -> form + suffix).toList()) + ")");
        }

        return String.join(operator, terms);
    }
}
