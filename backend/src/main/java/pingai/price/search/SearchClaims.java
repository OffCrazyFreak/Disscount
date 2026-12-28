package pingai.price.search;

import java.util.regex.Pattern;

import pingai.price.search.SearchRequirements.Condition;
import pingai.price.search.SearchRequirements.Parser;

enum SearchClaims {
    ALCOHOL_FREE("bez alkohol", "bez alkohola?|bezalkoholn[a-z]*|alcohol free|non alcoholic|alkoholfrei|without alcohol"),
    DECAF("bez kofein", "bez kofeina?|be[zs]kofeinsk[a-z]*|decaf(?:feinated)?|caffeine free|without caffeine|dekofeiniziran[a-z]*"),
    GLUTEN_FREE("bez glutena", "bez glutena?|bezglutensk[a-z]*|glutee?n ?free|without gluten"),
    LACTOSE_FREE("bez laktoz", "bez laktoz[e]?|bezlaktozn[a-z]*|lactose ?free|without lactose"),
    SUGAR_FREE("bez secer", "bez secera?|be[zs]secern[a-z]*|sugar ?free|(?:no|zero|without) sugars?(?! (?:[0-9]+ ?g )?(?:added|add)(?: |$)| alcohol| substitute| alternative)"),
    NO_ADDED_SUGAR("bez dodanog secer", "bez (?:dodan(?:og|oga|ih|im|i|e)|dodatka|dodavanja) secera?|(?:no|without) added sugars?|(?:no|zero) sugars? added");

    private final String variant;
    private final Pattern query;
    private final Condition condition;

    SearchClaims(String variant, String spellings) {
        this.variant = variant;
        query = SearchRequirements.wordPattern(spellings);
        // The worker publishes the claim format and its product evidence in the same transaction.
        condition = new Condition("(case when exists (select 1 from prices.search_variant where variant = '@claims-v1')"
                + " then ? = any(s.variants) else s.folded_name ~ ? end)", variant, SearchRequirements.words(spellings));
    }

    static boolean requested(String variant, SearchRequirements requirements) {
        for (SearchClaims claim : values()) {
            if (claim.variant.equals(variant)) return requirements.conditions().contains(claim.condition);
        }
        return false;
    }

    static void parse(Parser parser) {
        for (SearchClaims claim : values()) parser.take(claim.query, match -> claim.condition);
    }
}
