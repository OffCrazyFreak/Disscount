package pingai.price.search;

import java.math.BigDecimal;
import java.util.regex.MatchResult;
import java.util.regex.Pattern;

import pingai.price.search.SearchRequirements.Condition;
import pingai.price.search.SearchRequirements.Parser;

final class SearchProductModifiers {

    private static final Pattern DAIRY = SearchRequirements.wordPattern(
            "mlijeko|mlijeka|mlijekom|mleko|mliko|mlieko|mlijko|jogurt[a-z]*|vrhnj[a-z]*|sir|sira|sirevi|kefir[a-z]*");
    private static final String PERCENT = "(?<percent>\\d{1,2}(?:[., ]\\d{1,3})?)";
    private static final Pattern EXPLICIT_FAT = Pattern.compile(
            "(?<![a-z0-9.,])" + PERCENT + "\\s*(?:%\\s*(?:m\\.?\\s*m\\.?)?|m\\.\\s*m\\.?)");
    private static final Pattern IMPLICIT_FAT = Pattern.compile("(?<![a-z0-9.,])(?<percent>\\d[., ]\\d{1,2})\\s*$");

    private static final Pattern DIAPERS = SearchRequirements.wordPattern("pelen[a-z]+|pampers");
    private static final Pattern DIAPER_SIZE = Pattern.compile(
            "(?<![a-z0-9])(?:velicina|vel|size|broj|br)\\.?\\s*([0-8])(\\s*\\+)?(?![a-z0-9+])|(?<!\\S)([0-8])(\\s*\\+)?\\s*$");
    private static final String SIZE_LABEL = "(velicina|vel|size|broj|br) ";
    private static final String DIAPER_GRADE = "(newborn|mini|midi|maxi|junior|extra large|xl)";

    private static final String RANGE = "[-\u2010\u2011\u2012\u2013\u2014\u2212]";
    private static final Pattern CONDIMENT = SearchRequirements.wordPattern(
            "(?<mustard>senf(?:a|u|om)?|moutarde)|(?<mayo>majonez[aeui]|majonezom)|(?:kecap|ketchup)(?:a|u|om)?");
    // Every name a shopper may type, so "senf ili majonez" counts as two sauces.
    private static final Pattern SAUCE_NAMES = SearchRequirements.wordPattern(
            "(?<mustard>senf(?:a|u|om)?|moutarde|mustard|gorusic(?:a|e|u|om)?)"
                    + "|(?<mayo>majonez(?:a|e|u|i|om)?|mayo|mayonnaise)|(?:kecap|ketchup|ketch up)(?:a|u|om)?");
    private static final Pattern PEPPER = SearchRequirements.wordPattern("paprika paradajza?");
    private static final Pattern FLOUR = SearchRequirements.wordPattern("brasn[oau]");
    private static final Pattern FLOUR_TYPE = SearchRequirements.wordPattern("(?:tip ?|t ?)([0-9]{3,4})");
    private static final Pattern COCA_COLA_ZERO = SearchRequirements.wordPattern("(?:coca cola|kokakola|koka kola) zero");

    private SearchProductModifiers() {}

    static void parseExplicitFat(Parser parser) {
        if (parser.contains(DAIRY)) parser.take(EXPLICIT_FAT, SearchProductModifiers::fat);
    }

    static void parseImplicitFat(Parser parser) {
        if (parser.contains(DAIRY)) parser.take(IMPLICIT_FAT, SearchProductModifiers::fat);
    }

    private static Condition fat(MatchResult match) {
        BigDecimal percent = new BigDecimal(match.group("percent").replace(',', '.').replace(' ', '.'));
        if (percent.compareTo(BigDecimal.valueOf(100)) >= 0) return null;

        String[] parts = percent.stripTrailingZeros().toPlainString().split("\\.");
        String decimal = parts.length == 1 ? "([.,]0+)?" : "[., ]" + parts[1] + "0*";
        // The folded name loses the percent sign, so it cannot distinguish 2.8% from a size or a product code.
        return new Condition("s.name ~* ?", "(^|[^a-zA-Z0-9.,])0*" + parts[0] + decimal
                + "[[:space:]]*(%|m[.][[:space:]]*m[.]?)");
    }

    static void parseDiaperSize(Parser parser) {
        if (parser.contains(DIAPERS)) parser.take(DIAPER_SIZE, SearchProductModifiers::diaperSize);
    }

    private static Condition diaperSize(MatchResult match) {
        String size = match.group(1) == null ? match.group(3) : match.group(1);
        boolean plus = match.group(2) != null || match.group(4) != null;
        String label = "(veli[čc]ina|vel[.]?|size|broj|br[.]?)[[:space:]]*";
        String larger = size + "[[:space:]]*[+]";
        String plusSize = "(^|[^[:alnum:]])((" + label + "|" + DIAPER_GRADE + "[[:space:]-]+)" + larger
                + "($|[^[:alnum:]])|" + larger + "[[:space:]-]+" + DIAPER_GRADE + "($|[^[:alnum:]]))";
        // The size sits before the child's weight range, as in "Pampers 3 6-11kg 12/1".
        String beforeWeight = "(^|[[:space:]])" + (plus ? larger : size)
                + "[[:space:]]+[0-9]+[[:space:]]*" + RANGE + "[[:space:]]*[0-9]+[[:space:]]*kg($|[^[:alnum:]])";
        if (plus) return new Condition("s.name ~* ?", plusSize + "|" + beforeWeight);

        // Folding removes the dash in "3 midi 4-9 kg", making the lower weight look like a second size.
        String afterGrade = "(^|[^[:alnum:]])" + DIAPER_GRADE + "[^[:alnum:]]+" + size
                + "(?![[:space:]]*(" + RANGE + "[[:space:]]*[0-9]|kg|kom|/|[+]))($|[^[:alnum:]])";
        return new Condition("((s.folded_name ~ ? or s.name ~* ?) and s.name !~* ?)", SearchRequirements.words(
                SIZE_LABEL + size + "|" + size + " " + DIAPER_GRADE), beforeWeight + "|" + afterGrade, plusSize);
    }

    static boolean namesOneSauce(Parser parser) {
        return parser.matches(SAUCE_NAMES)
                .map(match -> match.group("mustard") != null ? "mustard" : match.group("mayo") != null ? "mayo" : "ketchup")
                .distinct().count() == 1;
    }

    // The shared category adds all three sauce names to every product's search document.
    static void requireCondiment(Parser parser) {
        parser.take(CONDIMENT, match -> {
            String sauce = "@sauce:ketchup";
            String names = "kecap[a-z]*|ketchup[a-z]*|ketch up";
            if (match.group("mustard") != null) {
                sauce = "@sauce:senf";
                names = "senf[a-z]*|mustard|moutarde|gorusic[a-z]*";
            }
            if (match.group("mayo") != null) {
                sauce = "@sauce:majoneza";
                names = "majonez[a-z]*|mayo|mayonnaise";
            }
            return new Condition("(s.type_id is distinct from 'mayonnaise-ketchup-mustard' or ? = any(s.variants)"
                    + " or s.folded_name ~ ?)", sauce, SearchRequirements.words(names));
        }, MatchResult::group);
    }

    static void parse(Parser parser) {
        parser.take(PEPPER, match -> Condition.nameMatches("paprika paradajza?"), MatchResult::group);

        if (parser.contains(FLOUR)) {
            parser.take(FLOUR_TYPE, match -> Condition.nameMatches("(tip ?|t ?)" + match.group(1)));
        }

        parser.take(COCA_COLA_ZERO, match -> new Condition("(s.folded_name ~ ? and s.folded_name !~ ?"
                + " and (s.folded_name ~ ? or (lower(s.brand) ~ ? and (s.type_id = 'cola' or s.type_id is null))))",
                SearchRequirements.words("zero"), SearchRequirements.words("fanta"),
                SearchRequirements.words("coca ?cola"), "^coca([- ]+cola)?$"), match -> " coca cola ");
    }
}
