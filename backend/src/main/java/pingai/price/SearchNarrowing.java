package pingai.price;

import java.util.Collection;
import java.util.List;

/**
 * What a shopper narrowed a search to: any of the aisles or types, and any of the brands. An unsure type guess counts
 * here, though the product shows no type, because a filter that hides a match is worse than one that lists a neighbour.
 */
record SearchNarrowing(Collection<String> aisles, Collection<String> types, Collection<String> brands) {

    static final String FITS_CATEGORY = """
            (cardinality(?::text[]) + cardinality(?::text[]) = 0
             or coalesce(aisle_id = any(?), false) or coalesce(type_id = any(?), false))""";

    static final String FITS_BRAND = """
            (cardinality(?::text[]) = 0
             or coalesce(lower(brand) = any(select lower(b) from unnest(?::text[]) b), false))""";

    static final String FITS = FITS_CATEGORY + " and " + FITS_BRAND;

    /** The values for FITS, in its order; a query with both parts apart must keep category before brand. */
    List<Object> arguments() {
        String[] aisleIds = aisles.toArray(String[]::new);
        String[] typeIds = types.toArray(String[]::new);
        String[] brandNames = brands.toArray(String[]::new);

        return List.of(aisleIds, typeIds, aisleIds, typeIds, brandNames, brandNames);
    }
}
