package pingai.price.ranges;

import java.time.Clock;
import java.util.List;
import java.util.Locale;
import java.util.function.UnaryOperator;

import pingai.price.ImportedVersion;
import pingai.price.PriceDtos.MoneyDto;
import pingai.price.PriceDtos.PriceMetaDto;
import pingai.price.ProductLinks;
import pingai.price.SearchRebuild;
import pingai.price.ranges.PriceRangeDtos.PriceRangeDto;
import pingai.price.ranges.PriceRangeDtos.PriceRangesDto;
import pingai.price.ranges.PriceRangeDtos.PriceRangesRequest;
import pingai.price.ranges.RecentRanges.Asked;
import pingai.shared.CanonicalBarcode;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Lowest and highest current prices over the stores of whole towns, whose names match exactly. */
@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
class PriceRangeService {

    // Read once: joining the store table per chain code read it thousands of times for a page of common products.
    // A store that sells the product under two codes counts with the cheaper one, as PriceService's offers do.
    private static final String RANGES = """
            with places as materialized (
                select st.id, st.chain_id from prices.store st join prices.chain c on c.id = st.chain_id
                where btrim(st.city) = any(?) and c.code = any(?)
            ), codes as materialized (
                select m.key, cp.id, cp.chain_id
                from unnest(?::text[], ?::text[]) as m(key, member)
                join prices.product p on p.key = m.member
                join prices.chain_product cp on cp.product_id = p.id
                where cp.chain_id in (select chain_id from places)
            ), shelf as (
                select distinct on (n.key, n.store_id) n.key, n.cents
                from (
                    -- OFFSET 0 unpacks the lists before the join; without it every code is paired with every store in town.
                    select codes.key, codes.chain_id, u.store_id, least(a.price_cents, nullif(a.special_cents, 0)) as cents
                    from codes join prices.price_group a on a.chain_product_id = codes.id
                    cross join lateral unnest(a.store_ids) as u(store_id)
                    offset 0
                ) n
                join places s on s.id = n.store_id and s.chain_id = n.chain_id
                order by n.key, n.store_id, n.cents
            )
            select key, min(cents) as min_cents, max(cents) as max_cents from shelf group by key order by key
            """;

    private final JdbcTemplate jdbc;

    private final RecentRanges recent = new RecentRanges(Clock.systemUTC());

    PriceRangeService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    PriceRangesDto ranges(PriceRangesRequest request) {
        PriceMetaDto meta = ImportedVersion.readGrouped(jdbc);
        Asked asked = new Asked(meta.version(), SearchRebuild.version(jdbc), sorted(request.keys(), CanonicalBarcode::of),
                sorted(request.chains(), chain -> chain.toLowerCase(Locale.ROOT)), sorted(request.cities(), city -> city));

        List<PriceRangeDto> items = recent.find(asked).orElseGet(() -> {
            List<PriceRangeDto> read = read(asked);
            recent.keep(asked, read);

            return read;
        });

        return new PriceRangesDto(items, meta);
    }

    private List<PriceRangeDto> read(Asked asked) {
        ProductLinks.Pairs pairs = ProductLinks.pairs(ProductLinks.resolve(jdbc, asked.keys().toArray(String[]::new)));

        return jdbc.query(RANGES,
                (rs, row) -> new PriceRangeDto(rs.getString("key"), MoneyDto.euro(rs.getLong("min_cents")),
                        MoneyDto.euro(rs.getLong("max_cents"))),
                asked.cities().toArray(String[]::new), asked.chains().toArray(String[]::new), pairs.asked(), pairs.members());
    }

    // The same choice in another order is the same question.
    private static List<String> sorted(List<String> values, UnaryOperator<String> clean) {
        return values.stream().map(String::strip).map(clean).distinct().sorted().toList();
    }
}
