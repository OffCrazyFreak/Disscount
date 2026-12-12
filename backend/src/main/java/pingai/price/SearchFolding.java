package pingai.price;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/** Lower case without diacritics, letter for letter as the worker folds names (worker/src/search/rebuild.ts, foldSql). */
final class SearchFolding {

    private static final String FROM = "čćđšžäöüßéèêëáàâíìîóòôúùûñ";
    private static final String TO = "ccdszaousseeeeaaaiiiooouuun";

    private SearchFolding() {}

    static String fold(String text) {
        StringBuilder folded = new StringBuilder(text.length());

        for (char c : text.toLowerCase(Locale.ROOT).toCharArray()) {
            int at = FROM.indexOf(c);
            folded.append(at < 0 ? c : TO.charAt(at));
        }

        return folded.toString();
    }

    /** The words Postgres's simple parser would keep from a folded text: letters and digits. */
    static List<String> words(String folded) {
        return Arrays.stream(folded.split("[^a-z0-9]+")).filter(word -> !word.isEmpty()).toList();
    }
}
