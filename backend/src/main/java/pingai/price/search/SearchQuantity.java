package pingai.price.search;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.regex.MatchResult;
import java.util.regex.Pattern;

import pingai.price.search.SearchRequirements.Condition;
import pingai.price.search.SearchRequirements.Parser;

record SearchQuantity(BigDecimal amount, String unit) {

    private static final String UNITS = "kg|gr?|dag|ml|cl|dl|lt|l|kom(?:ad[ae]?)?|m";
    private static final String NUMBER = "\\d+(?:[.,]\\d+)?|[.,]\\d+";
    private static final Pattern QUANTITY = Pattern.compile(
            "(?<![a-z0-9_./,:*×-])(?:(?<packs>\\d+)\\s*[x*×]\\s*)?"
                    + "(?:(?<!\\d\\s)(?<whole>\\d+)\\s+(?<fraction>\\d)\\s+|(?<number>" + NUMBER + ")\\s*)"
                    + "(?<unit>" + UNITS + ")(?![a-z0-9_:-])");
    private static final Pattern THOUSANDS = Pattern.compile("[1-9]\\d?[.,]\\d{3}");

    // As in the worker, a scale states its load and an empty container states its capacity.
    private static final Pattern LOAD = SearchRequirements.wordPattern(
            "vag[ae]|kolica|nosac[a-z]*|ljestv[a-z]*|drzac[a-z]*|polic[ae]|dizalic[a-z]*|stalak|kuk[ae]|nosivost");
    private static final Pattern CAPACITY = SearchRequirements.wordPattern(
            "cas[ae]|salic[a-z]*|vrc|bokal|lonac|lonc[a-z]*|zdjel[a-z]*|posud[a-z]*|kant[a-z]*|vrec[a-z]*"
                    + "|boc[ae]|bocic[a-z]*|staklenk[a-z]*|tegl[a-z]*|termos[a-z]*|kanist[a-z]*|bazen|ruksak|bojler");

    static void parse(Parser parser) {
        boolean load = parser.contains(LOAD);
        boolean capacity = parser.contains(CAPACITY);
        parser.take(QUANTITY, match -> {
            String unit = match.group("unit");
            if ((load && unit.matches("kg|gr?")) || (capacity && unit.matches("ml|cl|dl|lt|l"))) {
                String number = match.group("number");
                if (number == null || match.group("packs") != null) return null;
                return Condition.nameMatches(number.replaceAll("[.,]", " ") + " ?" + unit);
            }
            return condition(match);
        });
    }

    private static Condition condition(MatchResult match) {
        SearchQuantity quantity = read(match);
        if (quantity == null) return null;

        if (quantity.unit.equals("kom")) {
            return new Condition("((s.size_unit = ? and s.size_amount = ?)"
                    + " or ((s.size_unit is distinct from 'kom' or s.size_amount is null) and s.folded_name ~ ?))",
                    quantity.unit, quantity.amount,
                    SearchRequirements.words(quantity.amount.toPlainString() + " ?kom(ad[ae]?)?"));
        }

        return new Condition("(s.size_unit = ? and s.size_amount = ?)", quantity.unit, quantity.amount);
    }

    private static SearchQuantity read(MatchResult match) {
        String unit = match.group("unit");
        String number = match.group("number");
        if (number == null) number = match.group("whole") + "." + match.group("fraction");
        if (unit.matches("gr?|ml") && THOUSANDS.matcher(number).matches()) number = number.replaceAll("[.,]", "");

        BigDecimal value = new BigDecimal(number.replace(',', '.'));
        String packs = match.group("packs");
        if (packs != null && unit.equals("m")) return null;
        if (packs != null) value = value.multiply(new BigDecimal(packs));

        return switch (unit) {
            case "g", "gr" -> sized(value.movePointLeft(3), "kg");
            case "dag" -> sized(value.movePointLeft(2), "kg");
            case "ml" -> sized(value.movePointLeft(3), "l");
            case "cl" -> sized(value.movePointLeft(2), "l");
            case "dl" -> sized(value.movePointLeft(1), "l");
            case "lt", "l" -> sized(value, "l");
            case "kg", "m" -> sized(value, unit);
            default -> sized(value, "kom");
        };
    }

    private static SearchQuantity sized(BigDecimal amount, String unit) {
        BigDecimal rounded = amount.setScale(6, RoundingMode.HALF_UP).stripTrailingZeros();
        if (rounded.signum() <= 0 || rounded.compareTo(BigDecimal.valueOf(100_000)) >= 0) return null;
        if (unit.equals("kom") && amount.stripTrailingZeros().scale() > 0) return null;

        return new SearchQuantity(rounded, unit);
    }
}
