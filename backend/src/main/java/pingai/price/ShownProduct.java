package pingai.price;

import java.math.BigDecimal;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;

/**
 * What the search table shows for a product: the name and pack size the worker cleaned (issue #871), its brand only
 * once approved, and its aisle and type only where the category pages list it.
 */
public record ShownProduct(String name, String approvedBrand, String quantity, String unit, String aisleId, String typeId) {

    // The search table falls back to the key when no chain names the product; the chains' names do better here.
    private static final String SHOWN = """
            select key, nullif(name, key) as name, case when name_batch is not null then brand end as approved_brand,
                   size_amount, size_unit,
                   case when type_sure then aisle_id end as aisle_id, case when type_sure then type_id end as type_id
            from prices.search_product where key = any(?)
            """;

    static final ShownProduct NONE = new ShownProduct(null, null, null, null, null, null);

    /** By main key; a product the search table lacks is left out. */
    static Map<String, ShownProduct> byKey(JdbcTemplate jdbc, Collection<String> mainKeys) {
        Map<String, ShownProduct> shown = new HashMap<>();

        jdbc.query(SHOWN, rs -> {
            shown.put(rs.getString("key"), new ShownProduct(rs.getString("name"), rs.getString("approved_brand"),
                    amount(rs.getBigDecimal("size_amount")), rs.getString("size_unit"), rs.getString("aisle_id"), rs.getString("type_id")));
        }, (Object) mainKeys.toArray(String[]::new));

        return shown;
    }

    /** "0.5", never "0.500000" as the numeric column holds it. */
    public static String amount(BigDecimal value) {
        return value == null ? null : value.stripTrailingZeros().toPlainString();
    }
}
