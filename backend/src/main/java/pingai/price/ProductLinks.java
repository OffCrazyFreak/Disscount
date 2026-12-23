package pingai.price;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Product keys linked into one product (catalogue.product_link, plan step 5): a key answers with the prices of every
 * key of its product, and names the product's main key.
 */
public final class ProductLinks {

    private static final String RESOLVE = """
            select asked.key, coalesce(l.product_key, asked.key) as canonical_key,
                   array(select coalesce(l.product_key, asked.key)
                         union
                         select o.member_key from catalogue.current_link o
                         where o.product_key = coalesce(l.product_key, asked.key)) as members
            from unnest(?::text[]) with ordinality as asked(key, n)
            left join catalogue.current_link l on l.member_key = asked.key
            order by asked.n
            """;

    /** A requested key, its product's main key and every key of that product, the main key included. */
    public record Linked(String key, String canonicalKey, List<String> members) {}

    /** Asked and member keys side by side, for a query that joins prices on the member and answers per asked key. */
    public record Pairs(String[] asked, String[] members) {}

    private ProductLinks() {}

    public static Map<String, Linked> resolve(JdbcTemplate jdbc, String[] keys) {
        Map<String, Linked> linked = new LinkedHashMap<>();

        jdbc.query(RESOLVE, rs -> {
            String key = rs.getString("key");
            List<String> members = List.of((String[]) rs.getArray("members").getArray());

            linked.put(key, new Linked(key, rs.getString("canonical_key"), members));
        }, (Object) keys);

        return linked;
    }

    public static Pairs pairs(Map<String, Linked> linked) {
        List<String> asked = new ArrayList<>();
        List<String> members = new ArrayList<>();

        for (Linked product : linked.values()) {
            for (String member : product.members()) {
                asked.add(product.key());
                members.add(member);
            }
        }

        return new Pairs(asked.toArray(String[]::new), members.toArray(String[]::new));
    }
}
