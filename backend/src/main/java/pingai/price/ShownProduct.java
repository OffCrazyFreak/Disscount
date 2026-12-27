package pingai.price;

import java.math.BigDecimal;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;

/** The name and pack size the search table shows for a product, which the worker cleans and sizes (issue #871). */
public record ShownProduct(String name, String approvedBrand, String quantity, String unit) {

    static Optional<ShownProduct> of(JdbcTemplate jdbc, String key) {
        // The search table falls back to the key when no chain names the product; the chains' names do better here.
        return jdbc.query("""
                select nullif(name, key) as name, case when name_batch is not null then brand end as approved_brand,
                       size_amount, size_unit
                from prices.search_product where key = ?
                """,
                (rs, row) -> new ShownProduct(rs.getString("name"), rs.getString("approved_brand"),
                        amount(rs.getBigDecimal("size_amount")), rs.getString("size_unit")),
                key).stream().findFirst();
    }

    /** "0.5", never "0.500000" as the numeric column holds it. */
    public static String amount(BigDecimal value) {
        return value == null ? null : value.stripTrailingZeros().toPlainString();
    }
}
