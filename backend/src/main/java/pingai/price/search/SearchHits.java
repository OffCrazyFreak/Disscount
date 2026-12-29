package pingai.price.search;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import pingai.price.ChainPrices;
import pingai.price.PriceDtos.ChainPriceDto;
import pingai.price.PriceDtos.SearchHitDto;
import pingai.price.ProductLinks;
import pingai.price.ShownProduct;
import pingai.price.SearchRebuild;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * A page of products from the search table, with each chain's lowest, highest and average price in one query, as
 * ProductLookup gives one: a code moved to another barcode keeps its prices until the day's import clears them, and
 * current codes name the chain. The figures come from the worker's newest chain_price_history row, written in the same
 * transaction as price_group, because adding up every store live took seconds a page (Sentry DISSCOUNT-BACKEND-M).
 * The worker prepares the same answer with each search rebuild (worker/src/search/rebuild.ts), which spares a page most
 * of its reads; this live lookup answers for products it has not prepared and while a rebuild is due, also after a failed one.
 */
final class SearchHits {

    private static final String PREPARED = """
            select h.key, c.* from prices.search_hit h
            cross join lateral jsonb_to_recordset(h.chains) as c(chain text, code text, name text, brand text, category text,
                unit text, quantity text, price_date date, min_cents bigint, max_cents bigint, avg_cents bigint)
            where h.key = any(?)
            order by h.key, c.chain
            """;

    private SearchHits() {}

    /** The products under these main keys, in their order. */
    static List<SearchHitDto> read(JdbcTemplate jdbc, List<String> keys) {
        if (keys.isEmpty()) return List.of();

        Map<String, SearchHitDto> byKey = new HashMap<>();
        boolean current = SearchRebuild.read(jdbc).current();
        Map<String, List<ChainPriceDto>> chains = chainPrices(jdbc, keys, current);

        // A guess the labeller is unsure of places no product, as on the category pages.
        jdbc.query("""
                select key, name, brand, size_amount, size_unit,
                       case when type_sure then type_id end as type_id,
                       case when type_sure then aisle_id end as aisle_id
                from prices.search_product where key = any(?)
                """, rs -> {
            String key = rs.getString("key");

            byKey.put(key, new SearchHitDto(key, rs.getString("name"), rs.getString("brand"), rs.getString("type_id"),
                    rs.getString("aisle_id"), current ? ShownProduct.amount(rs.getBigDecimal("size_amount")) : null,
                    current ? rs.getString("size_unit") : null, chains.getOrDefault(key, List.of())));
        }, (Object) keys.toArray(String[]::new));

        return keys.stream().map(byKey::get).filter(Objects::nonNull).toList();
    }

    private static Map<String, List<ChainPriceDto>> chainPrices(JdbcTemplate jdbc, List<String> keys, boolean current) {
        Map<String, List<ChainPriceDto>> chains = new HashMap<>();

        if (current) {
            chains.putAll(ChainPrices.read(jdbc, PREPARED, (Object) keys.toArray(String[]::new)));
        }

        String[] missing = keys.stream().filter(key -> !chains.containsKey(key)).toArray(String[]::new);

        if (missing.length > 0) {
            chains.putAll(ChainPrices.live(jdbc, ProductLinks.pairs(ProductLinks.resolve(jdbc, missing))));
        }

        return chains;
    }
}
