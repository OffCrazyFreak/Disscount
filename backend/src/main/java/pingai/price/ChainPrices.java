package pingai.price;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import pingai.price.PriceDtos.ChainPriceDto;
import pingai.price.PriceDtos.MoneyDto;

/**
 * Each chain's lowest, highest and average price of any number of products, a chain's codes combined as in ChainHistory
 * from the worker's newest chain_price_history rows. A code moved to another barcode keeps its prices until the day's
 * import clears them, so readers see the last published day whole; the chain's lowest-id current code names it.
 */
public final class ChainPrices {

    private static final String LIVE = """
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

    private ChainPrices() {}

    /** By asked key, the chains in the order of their codes; a product without prices is left out. */
    public static Map<String, List<ChainPriceDto>> live(JdbcTemplate jdbc, ProductLinks.Pairs pairs) {
        return read(jdbc, LIVE, pairs.asked(), pairs.members());
    }

    /** For a query that answers the columns of a chain's price under a key. */
    public static Map<String, List<ChainPriceDto>> read(JdbcTemplate jdbc, String sql, Object... arguments) {
        Map<String, List<ChainPriceDto>> byKey = new HashMap<>();

        jdbc.query(sql, rs -> {
            byKey.computeIfAbsent(rs.getString("key"), key -> new ArrayList<>()).add(chainPrice(rs));
        }, arguments);

        return byKey;
    }

    private static ChainPriceDto chainPrice(ResultSet rs) throws SQLException {
        return new ChainPriceDto(rs.getString("chain"), rs.getString("code"), rs.getString("name"), rs.getString("brand"),
                rs.getString("category"), rs.getString("unit"), rs.getString("quantity"),
                MoneyDto.euro(rs.getLong("min_cents")), MoneyDto.euro(rs.getLong("max_cents")),
                MoneyDto.euro(rs.getLong("avg_cents")), rs.getObject("price_date", LocalDate.class));
    }
}
