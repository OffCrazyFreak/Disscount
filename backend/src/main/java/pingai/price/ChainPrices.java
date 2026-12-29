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

/** A code moved to another barcode keeps its prices until the day's import clears them, so the last published day stays whole. */
public final class ChainPrices {

    private static final String LIVE = """
            with shown as (select chain_id, max(data_date) as price_date from prices.chain_day group by chain_id),
            members as (select * from unnest(?::text[], ?::text[]) as m(key, member)),
            groups as materialized (
                select m.key, cp.chain_id, cp.id, g.store_ids, least(g.price_cents, nullif(g.special_cents, 0)) as cents
                from members m
                join prices.product p on p.key = m.member
                join prices.chain_product cp on cp.product_id = p.id
                join prices.price_group g on g.chain_product_id = cp.id
            ), summary as (
                select key, chain_id, min(id) = max(id) as single_code, min(cents) as low, max(cents) as high,
                       round(sum(cents::numeric * cardinality(store_ids)) / sum(cardinality(store_ids)))::int as mean
                from groups group by key, chain_id
            ), priced as (
                select key, chain_id, low as min_cents, high as max_cents, mean as avg_cents
                from summary where single_code
                union all
                select key, chain_id, min(cents), max(cents), round(avg(cents))::int
                from (
                    select g.key, g.chain_id, store_id, min(g.cents) as cents
                    from groups g join summary s using (key, chain_id)
                    cross join lateral unnest(g.store_ids) as u(store_id)
                    where not s.single_code group by g.key, g.chain_id, store_id
                ) cheapest group by key, chain_id
            ), named as (
                select distinct on (m.key, cp.chain_id) m.key, cp.chain_id, cp.code, cp.name, cp.brand, cp.category,
                       cp.unit, cp.quantity
                from members m
                join prices.product p on p.key = m.member
                join prices.chain_product cp on cp.product_id = p.id
                where exists (select 1 from groups g where g.key = m.key and g.id = cp.id)
                order by m.key, cp.chain_id, cp.replaced_on is not null, cp.id
            )
            select v.key, c.code as chain, n.code, coalesce(guarded.name, n.name) as name, n.brand, n.category, n.unit, n.quantity, s.price_date,
                   v.min_cents, v.max_cents, v.avg_cents
            from priced v
            join named n on n.key = v.key and n.chain_id = v.chain_id
            join prices.chain c on c.id = v.chain_id
            join shown s on s.chain_id = v.chain_id
            left join catalogue.current_link l on l.member_key = v.key
            left join prices.search_hit h on h.key = coalesce(l.product_key, v.key)
            left join lateral jsonb_to_recordset(h.chains) as guarded(chain text, code text, name text, guarded_source text)
              on guarded.chain = c.code and guarded.code = n.code and guarded.guarded_source = md5(regexp_replace(lower(n.name), '(?<![0-9])[^[:alnum:]]+', ' ', 'g'))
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
