package pingai.price;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import pingai.price.PriceDtos.ChainPriceDto;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Each chain's lowest, highest and average price for a page of search hits, in one query, as PriceService gives one: a
 * code moved to another barcode keeps its prices until the day's import clears them, and current codes name the chain.
 */
final class SearchChainPrices {

    private static final String CHAINS = """
            with shown as (select chain_id, max(data_date) as price_date from prices.chain_day group by chain_id),
            members as (select * from unnest(?::text[], ?::text[]) as m(key, member)),
            priced as (
                select m.key, cp.id, cp.chain_id,
                       least(a.price_cents, coalesce(nullif(a.special_cents, 0), a.price_cents)) as cents
                from members m
                join prices.product p on p.key = m.member
                join prices.chain_product cp on cp.product_id = p.id
                join prices.current_price a on a.chain_product_id = cp.id
                where a.available is distinct from false
            ), named as (
                select distinct on (m.key, cp.chain_id) m.key, cp.chain_id, cp.code, cp.name, cp.brand, cp.category,
                       cp.unit, cp.quantity
                from members m
                join prices.product p on p.key = m.member
                join prices.chain_product cp on cp.product_id = p.id
                order by m.key, cp.chain_id, cp.replaced_on is not null, cp.id
            )
            select v.key, c.code as chain, n.code, n.name, n.brand, n.category, n.unit, n.quantity, s.price_date,
                   min(v.cents) as min_cents, max(v.cents) as max_cents, round(avg(v.cents)) as avg_cents
            from priced v
            join named n on n.key = v.key and n.chain_id = v.chain_id
            join prices.chain c on c.id = v.chain_id
            join shown s on s.chain_id = v.chain_id
            group by v.key, v.id, c.code, n.code, n.name, n.brand, n.category, n.unit, n.quantity, s.price_date
            order by v.key, c.code, v.id
            """;

    private SearchChainPrices() {}

    static Map<String, List<ChainPriceDto>> read(JdbcTemplate jdbc, List<String> keys) {
        ProductLinks.Pairs pairs = ProductLinks.pairs(ProductLinks.resolve(jdbc, keys.toArray(String[]::new)));
        Map<String, List<ChainPriceDto>> chains = new LinkedHashMap<>();

        jdbc.query(CHAINS, rs -> {
            chains.computeIfAbsent(rs.getString("key"), key -> new ArrayList<>())
                    .add(PriceService.chainPrice(rs));
        }, pairs.asked(), pairs.members());

        return chains;
    }
}
