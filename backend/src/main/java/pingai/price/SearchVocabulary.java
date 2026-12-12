package pingai.price;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The catalogue's own words (prices.search_word), so a query word the catalogue lacks maps to the closest word it has,
 * first letter kept (price platform plan, step 5 D).
 */
final class SearchVocabulary {

    private static final int MIN_TYPO_LENGTH = 4;
    private static final int TWO_TYPOS_FROM_LENGTH = 8;

    // A word on this many products or fewer may still be a typo of a word on 50 times as many.
    private static final int RARE = 3;
    private static final int MORE_COMMON = 50;

    private final Map<String, Integer> products = new HashMap<>();
    private final Map<Character, List<String>> byFirstLetter = new HashMap<>();

    SearchVocabulary(Map<String, Integer> words) {
        products.putAll(words);

        for (String word : words.keySet()) {
            byFirstLetter.computeIfAbsent(word.charAt(0), letter -> new ArrayList<>()).add(word);
        }
    }

    /** The word itself when common or too short; else the closest word, most used first; else the word itself. */
    String correct(String word, boolean prefix) {
        if (word.length() < MIN_TYPO_LENGTH || !word.chars().allMatch(Character::isLetter)) return word;

        int known = products.getOrDefault(word, 0);

        if (known > RARE) return word;

        List<String> candidates = byFirstLetter.getOrDefault(word.charAt(0), List.of());

        if (known == 0 && prefix && candidates.stream().anyMatch(candidate -> candidate.startsWith(word))) return word;

        int allowed = word.length() >= TWO_TYPOS_FROM_LENGTH ? 2 : 1;
        String best = word;
        int bestDistance = allowed + 1;
        int bestProducts = -1;

        for (String candidate : candidates) {
            if (candidate.equals(word) || Math.abs(candidate.length() - word.length()) > allowed) continue;
            // A word the catalogue has, though rarely, gives way only to a far more common one: MLIJKO on one sun lotion.
            if (known > 0 && products.get(candidate) < known * MORE_COMMON) continue;

            int distance = distance(word, candidate, allowed);
            int used = products.get(candidate);

            if (distance < bestDistance || (distance == bestDistance && used > bestProducts)) {
                best = candidate;
                bestDistance = distance;
                bestProducts = used;
            }
        }

        return bestDistance <= allowed ? best : word;
    }

    // Levenshtein distance with a cap: anything past the cap counts as cap plus one.
    private static int distance(String a, String b, int cap) {
        int[] previous = new int[b.length() + 1];
        int[] current = new int[b.length() + 1];

        for (int j = 0; j <= b.length(); j++) previous[j] = j;

        for (int i = 1; i <= a.length(); i++) {
            current[0] = i;
            int rowMin = current[0];

            for (int j = 1; j <= b.length(); j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                current[j] = Math.min(Math.min(current[j - 1] + 1, previous[j] + 1), previous[j - 1] + cost);
                rowMin = Math.min(rowMin, current[j]);
            }

            if (rowMin > cap) return cap + 1;

            int[] swap = previous;
            previous = current;
            current = swap;
        }

        return previous[b.length()];
    }
}
