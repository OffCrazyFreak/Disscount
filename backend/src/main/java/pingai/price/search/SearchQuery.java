package pingai.price.search;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;

import pingai.shared.CanonicalBarcode;

/**
 * A search text read once: its folded form, its words after the typo fix, and the full-text queries built from them:
 * every word as written, every word with the last one as a prefix (the user may still be typing it), and any word that
 * says something on its own.
 */
record SearchQuery(String key, String folded, List<String> words, String allExact, String allWords, String anyWord) {

    // A single letter would match most of the catalogue by prefix.
    private static final int MIN_LETTERS = 2;

    // A barcode, or a chain code key such as konzum:123, is looked up as a product key first.
    private static final Pattern KEY = Pattern.compile("^(\\d{8,50}|[a-z0-9_-]+:\\S{1,64})$");

    // "za" alone matches 188,000 products (dev, 2026-12-24). Words that change the meaning, such as "bez", are not here.
    private static final Set<String> WEAK_WORDS = Set.of("i", "u", "o", "a", "s", "sa", "z", "za", "od", "do", "na", "iz",
            "po", "ili", "te", "k");
    private static final Set<String> SIZE_WORDS = Set.of("x", "g", "gr", "dag", "kg", "ml", "cl", "dl", "l", "mm",
            "cm", "m", "kom", "d");

    // "100", or a size written together: "1l", "500g".
    private static final Pattern NUMBER_OR_SIZE = Pattern.compile("\\d{1,3}|\\d+(g|gr|dag|kg|ml|cl|dl|l|mm|cm|m|kom|d)");

    /** dictionary answers which of the words the Croatian dictionary knows; those are never taken for typos. */
    static SearchQuery parse(String text, SearchVocabulary vocabulary, SearchSynonyms synonyms,
                             Function<List<String>, Set<String>> dictionary) {
        String trimmed = text.strip();
        String key = KEY.matcher(trimmed).matches() ? CanonicalBarcode.of(trimmed) : null;
        List<String> original = SearchFolding.words(SearchFolding.fold(trimmed));
        List<SearchSynonyms.QueryWord> rewritten = synonyms.rewrite(original, SearchQuery::isSize);
        List<String> raw = rewritten.stream().map(SearchSynonyms.QueryWord::text).toList();
        Set<String> known = raw.isEmpty() ? Set.of() : dictionary.apply(raw);
        List<String> words = new ArrayList<>();

        for (int i = 0; i < raw.size(); i++) {
            String word = raw.get(i);
            words.add(rewritten.get(i).reviewed() || known.contains(word) ? word
                    : vocabulary.correct(word, i == raw.size() - 1));
        }

        String exact = allTerms(words, rewritten, synonyms, false);
        String allWords = allTerms(words, rewritten, synonyms, true);
        String anyWord = rewritten.stream().anyMatch(word -> word.literal() || word.alias()) ? allWords
                : String.join(" | ", strongTerms(words, synonyms));

        return new SearchQuery(key, String.join(" ", words), words, exact,
                allWords, anyWord.isEmpty() ? allWords : anyWord);
    }

    boolean isEmpty() {
        return key == null && String.join("", words).length() < MIN_LETTERS;
    }

    // A retailer spelling is an alternative for its phrase only. Keep corrections elsewhere in the query.
    private static String allTerms(List<String> words, List<SearchSynonyms.QueryWord> rewritten,
                                   SearchSynonyms synonyms, boolean prefixLast) {
        List<String> terms = terms(words, synonyms, prefixLast);
        List<String> groups = new ArrayList<>();
        for (int i = 0; i < terms.size();) {
            SearchSynonyms.QueryWord word = rewritten.get(i);
            if (!word.alias()) {
                groups.add(terms.get(i++));
                continue;
            }

            String standard = String.join(" & ", terms.subList(i, i + word.length()));
            String retailer = String.join(" & ", terms(word.retailer(), synonyms, false));
            groups.add("((" + standard + ") | (" + retailer + "))");
            i += word.length();
        }
        return String.join(" & ", groups);
    }

    private static List<String> strongTerms(List<String> words, SearchSynonyms synonyms) {
        List<String> terms = terms(words, synonyms, true);
        List<String> strong = new ArrayList<>();

        for (int i = 0; i < words.size(); i++) {
            if (!isWeak(words.get(i))) strong.add(terms.get(i));
        }

        return strong;
    }

    private static boolean isWeak(String word) {
        return WEAK_WORDS.contains(word) || isSize(word);
    }

    private static boolean isSize(String word) {
        return SIZE_WORDS.contains(word) || NUMBER_OR_SIZE.matcher(word).matches();
    }

    // Words hold only a to z and 0 to 9, so they are safe inside to_tsquery.
    private static List<String> terms(List<String> words, SearchSynonyms synonyms, boolean prefixLast) {
        List<String> terms = new ArrayList<>();

        for (int i = 0; i < words.size(); i++) {
            String suffix = prefixLast && i == words.size() - 1 ? ":*" : "";
            List<String> forms = new ArrayList<>(List.of(words.get(i)));

            forms.addAll(synonyms.alternatives(words.get(i)));
            terms.add("(" + String.join(" | ", forms.stream().map(form -> form + suffix).toList()) + ")");
        }

        return terms;
    }
}
