package pingai.price.search;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import pingai.price.PriceDtos.ChainPriceDto;
import pingai.price.PriceDtos.SearchHitDto;
import pingai.price.PriceService;
import pingai.price.ProductLinks;
import pingai.price.ShownProduct;
import pingai.price.SearchRebuild;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * A page of products from the search table, with each chain's lowest, highest and average price in one query, as
 * PriceService gives one: a code moved to another barcode keeps its prices until the day's import clears them, and
 * current codes name the chain. The figures come from the worker's newest chain_price_history row, written in the same
 * transaction as current_price, because adding up every store live took seconds a page (Sentry DISSCOUNT-BACKEND-M).
 * The worker prepares the same answer with each search rebuild (worker/src/search/rebuild.ts), which spares a page most
 * of its reads; this live lookup answers for products it has not prepared and while a rebuild is due, also after a failed one.
 */
final class SearchHits {

    private static final String CHAINS = """
            with shown as (select chain_id, max(data_date) as price_date from prices.chain_day group by chain_id),
            members as (select * from unnest(?::text[], ?::text[]) as m(key, member)),
            priced as (
                select m.key, cp.chain_id, min(h.min_cents) as min_cents, max(h.max_cents) as max_cents,
                       round(sum(h.avg_cents::numeric * h.stores) / sum(h.stores))::int as avg_cents
                from members m
                join prices.product p on p.key = m.member
                join prices.chain_product cp on cp.product_id = p.id
                cross join lateral (
                    select min_cents, max_cents, avg_cents, stores from prices.chain_price_history
                    where chain_product_id = cp.id order by data_date desc limit 1
                ) h
                -- The live check drops a chain whose file stopped coming, which leaves its last history row behind.
                where h.avg_cents is not null and exists (
                    select 1 from prices.current_price a
                    where a.chain_product_id = cp.id and a.available is distinct from false)
                group by m.key, cp.chain_id
            ), named as (
                select distinct on (m.key, cp.chain_id) m.key, cp.chain_id, cp.code, cp.name, cp.brand, cp.category,
                       cp.unit, cp.quantity
                from members m
                join prices.product p on p.key = m.member
                join prices.chain_product cp on cp.product_id = p.id
                order by m.key, cp.chain_id, cp.replaced_on is not null, cp.id
            )
            select v.key, c.code as chain, n.code, n.name, n.brand, n.category, n.unit, n.quantity, s.price_date,
                   v.min_cents, v.max_cents, v.avg_cents
            from priced v
            join named n on n.key = v.key and n.chain_id = v.chain_id
            join prices.chain c on c.id = v.chain_id
            join shown s on s.chain_id = v.chain_id
            order by v.key, c.code
            """;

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
        Map<String, List<ChainPriceDto>> chains = chainPrices(jdbc, keys);

        // A guess the labeller is unsure of places no product, as on the category pages.
        jdbc.query("""
                select key, name, brand, size_amount, size_unit,
                       case when type_sure then type_id end as type_id,
                       case when type_sure then aisle_id end as aisle_id
                from prices.search_product where key = any(?)
                """, rs -> {
            String key = rs.getString("key");

            byKey.put(key, new SearchHitDto(key, rs.getString("name"), rs.getString("brand"), rs.getString("type_id"),
                    rs.getString("aisle_id"), ShownProduct.amount(rs.getBigDecimal("size_amount")),
                    rs.getString("size_unit"), chains.getOrDefault(key, List.of())));
        }, (Object) keys.toArray(String[]::new));

        return keys.stream().map(byKey::get).filter(Objects::nonNull).toList();
    }

    private static Map<String, List<ChainPriceDto>> chainPrices(JdbcTemplate jdbc, List<String> keys) {
        Map<String, List<ChainPriceDto>> chains = new HashMap<>();

        if (SearchRebuild.read(jdbc).current()) collect(jdbc, chains, PREPARED, (Object) keys.toArray(String[]::new));

        String[] missing = keys.stream().filter(key -> !chains.containsKey(key)).toArray(String[]::new);

        if (missing.length > 0) {
            ProductLinks.Pairs pairs = ProductLinks.pairs(ProductLinks.resolve(jdbc, missing));
            collect(jdbc, chains, CHAINS, pairs.asked(), pairs.members());
        }

        return chains;
    }

    private static void collect(JdbcTemplate jdbc, Map<String, List<ChainPriceDto>> chains, String sql,
                                Object... arguments) {
        jdbc.query(sql, rs -> {
            chains.computeIfAbsent(rs.getString("key"), key -> new ArrayList<>()).add(PriceService.chainPrice(rs));
        }, arguments);
    }
}
