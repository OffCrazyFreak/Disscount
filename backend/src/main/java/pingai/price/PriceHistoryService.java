package pingai.price;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import pingai.price.PriceDtos.ChainCoverageDto;
import pingai.price.PriceDtos.ChainHistoryDto;
import pingai.price.PriceDtos.PriceHistoryDto;
import pingai.price.PriceDtos.PriceMetaDto;
import pingai.price.PriceDtos.ProductHistoryDto;
import pingai.shared.CanonicalBarcode;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Each chain's price of the given products over a range, from the worker's prices.chain_price_history
 * (docs/PRICE-WORKER.md): the last row before the range plus the rows in it, which the charts draw as steps.
 */
@Service
// One snapshot, so an import committing between the reads cannot mix two days.
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
class PriceHistoryService {

    private static final String POINTS = """
            with codes as (
                select m.key, c.code as chain, cp.id
                from unnest(?::text[], ?::text[]) as m(key, member)
                join prices.product p on p.key = m.member
                join prices.chain_product cp on cp.product_id = p.id
                join prices.chain c on c.id = cp.chain_id
            )
            select codes.key, codes.chain, codes.id, h.data_date, h.avg_cents,
                   coalesce(h.min_cents, h.avg_cents) as min_cents, coalesce(h.max_cents, h.avg_cents) as max_cents, h.stores
            from codes
            cross join lateral (
                (select * from prices.chain_price_history a
                 where a.chain_product_id = codes.id and a.data_date <= ? order by a.data_date desc limit 1)
                union all
                (select * from prices.chain_price_history b
                 where b.chain_product_id = codes.id and b.data_date > ? and b.data_date <= ?)
            ) h
            order by codes.key, codes.chain, h.data_date, codes.id
            """;

    private static final String COVERAGE = """
            with chains as (
                select c.id, c.code, min(d.data_date) as first_day
                from prices.chain c join prices.chain_day d on d.chain_id = c.id
                where c.code = any(?) group by c.id, c.code
            )
            select chains.code, greatest(?::date, chains.first_day) + offset_days as day
            from chains
            cross join generate_series(0, ?::date - greatest(?::date, chains.first_day)) as offset_days
            where not exists (
                select 1 from prices.chain_day d
                where d.chain_id = chains.id and d.data_date = greatest(?::date, chains.first_day) + offset_days
                  and not d.partial)
            order by chains.code, day
            """;

    private final JdbcTemplate jdbc;

    PriceHistoryService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public PriceHistoryDto history(Collection<String> keys, LocalDate from) {
        PriceMetaDto meta = ImportedVersion.read(jdbc);
        LocalDate first = jdbc.queryForObject("select min(data_date) from prices.chain_day", LocalDate.class);
        LocalDate to = jdbc.queryForObject("select max(data_date) from prices.chain_day", LocalDate.class);

        if (first == null || to == null) return new PriceHistoryDto(from, from, List.of(), List.of(), meta);

        // Inside the days any chain published, which also keeps an absurd year out of Postgres's date range.
        LocalDate start = from.isAfter(to) ? to : from.isBefore(first) ? first : from;
        String[] canonical = keys.stream().map(CanonicalBarcode::of).distinct().toArray(String[]::new);
        Map<String, ProductLinks.Linked> linked = ProductLinks.resolve(jdbc, canonical);
        ProductLinks.Pairs pairs = ProductLinks.pairs(linked);
        Map<String, Map<String, List<ChainHistory.Row>>> rows = new LinkedHashMap<>();

        jdbc.query(POINTS, (ResultSet rs) -> {
            rows.computeIfAbsent(rs.getString("key"), key -> new LinkedHashMap<>())
                    .computeIfAbsent(rs.getString("chain"), chain -> new ArrayList<>())
                    .add(row(rs));
        }, pairs.asked(), pairs.members(), start, start, to);

        List<ProductHistoryDto> items = rows.entrySet().stream()
                .map(product -> new ProductHistoryDto(product.getKey(), linked.get(product.getKey()).canonicalKey(),
                        product.getValue().entrySet().stream()
                        .map(chain -> new ChainHistoryDto(chain.getKey(), ChainHistory.points(chain.getValue(), start)))
                        .toList()))
                .toList();
        String[] chains = rows.values().stream().flatMap(chain -> chain.keySet().stream()).distinct()
                .toArray(String[]::new);

        return new PriceHistoryDto(start, to, items, coverage(chains, start, to), meta);
    }

    private List<ChainCoverageDto> coverage(String[] chains, LocalDate from, LocalDate to) {
        Map<String, List<LocalDate>> missing = new LinkedHashMap<>();

        for (String chain : chains) missing.put(chain, new ArrayList<>());

        jdbc.query(COVERAGE, (ResultSet rs) -> {
            missing.get(rs.getString("code")).add(rs.getObject("day", LocalDate.class));
        }, chains, from, to, from, from);

        return missing.entrySet().stream().map(chain -> new ChainCoverageDto(chain.getKey(), chain.getValue())).toList();
    }

    private static ChainHistory.Row row(ResultSet rs) throws SQLException {
        return new ChainHistory.Row(rs.getLong("id"), rs.getObject("data_date", LocalDate.class),
                rs.getObject("avg_cents", Integer.class), rs.getObject("min_cents", Integer.class),
                rs.getObject("max_cents", Integer.class), rs.getInt("stores"));
    }
}
