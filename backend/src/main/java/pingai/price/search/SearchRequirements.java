package pingai.price.search;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;
import java.util.regex.MatchResult;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

record SearchRequirements(String text, List<Condition> conditions, boolean needsAllWords) {

    private static final Pattern PRODUCT_KEY = Pattern.compile("\\d{8,50}|[a-z0-9_-]+:\\S{1,64}");
    private static final Pattern PRODUCT_WORD = Pattern.compile("[a-z][a-z0-9]+");

    static SearchRequirements parse(String original) {
        String folded = SearchFolding.fold(original);
        if (PRODUCT_KEY.matcher(folded.strip()).matches()) return new SearchRequirements(original, List.of(), false);

        Parser parser = new Parser(folded);
        SearchProductModifiers.parseExplicitFat(parser);
        SearchQuantity.parse(parser);
        SearchProductModifiers.parseImplicitFat(parser);
        SearchProductModifiers.parseDiaperSize(parser);
        parser.text = String.join(" ", SearchFolding.words(parser.text));
        SearchClaims.parse(parser);
        SearchProductModifiers.parse(parser);
        boolean needsAllWords = !parser.conditions.isEmpty();
        // "senf ili kečap" alone asks for either sauce, so neither one is required.
        if (needsAllWords || SearchProductModifiers.namesOneSauce(parser)) {
            SearchProductModifiers.requireCondiment(parser);
        }

        if (parser.conditions.isEmpty() || !PRODUCT_WORD.matcher(parser.text).find()) {
            return new SearchRequirements(original, List.of(), false);
        }

        return new SearchRequirements(parser.text.strip().replaceAll(" +", " "), List.copyOf(parser.conditions),
                needsAllWords);
    }

    String predicate(List<Object> arguments) {
        StringBuilder sql = new StringBuilder();

        for (Condition condition : conditions) {
            sql.append(" and ").append(condition.sql());
            arguments.addAll(condition.arguments());
        }

        return sql.toString();
    }

    static String words(String pattern) {
        return "(^| )(" + pattern + ")( |$)";
    }

    static Pattern wordPattern(String pattern) {
        return Pattern.compile("(?<![a-z0-9])(?:" + pattern + ")(?![a-z0-9])");
    }

    record Condition(String sql, List<Object> arguments) {

        Condition(String sql, Object... arguments) {
            this(sql, List.of(arguments));
        }

        static Condition nameMatches(String words) {
            return new Condition("s.folded_name ~ ?", SearchRequirements.words(words));
        }
    }

    static final class Parser {

        private String text;
        private final List<Condition> conditions = new ArrayList<>();

        private Parser(String text) {
            this.text = text;
        }

        Stream<MatchResult> matches(Pattern pattern) {
            return pattern.matcher(text).results();
        }

        boolean contains(Pattern pattern) {
            return pattern.matcher(text).find();
        }

        void take(Pattern pattern, Function<MatchResult, Condition> condition) {
            take(pattern, condition, ignored -> " ");
        }

        void take(Pattern pattern, Function<MatchResult, Condition> condition, Function<MatchResult, String> replacement) {
            Matcher matches = pattern.matcher(text);
            StringBuilder remaining = new StringBuilder();

            while (matches.find()) {
                MatchResult match = matches.toMatchResult();
                Condition found = condition.apply(match);
                if (found == null) continue;

                if (!conditions.contains(found)) conditions.add(found);
                matches.appendReplacement(remaining, Matcher.quoteReplacement(replacement.apply(match)));
            }

            text = matches.appendTail(remaining).toString();
        }
    }
}
