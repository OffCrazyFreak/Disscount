package pingai.price.ranges;

import java.time.Clock;
import java.util.List;
import java.util.Locale;
import java.util.function.UnaryOperator;

import pingai.price.ImportedVersion;
import pingai.price.PriceDtos.MoneyDto;
import pingai.price.PriceDtos.PriceMetaDto;
import pingai.price.ProductLinks;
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
            ), shelf as (
                select distinct on (n.key, a.store_id) n.key, least(a.price_cents, nullif(a.special_cents, 0)) as cents
                from codes n
                -- Only the chain's own stores; without it every code is looked up in every store in town.
                join places s on s.chain_id = n.chain_id
                join prices.current_price a on a.chain_product_id = n.id and a.store_id = s.id
                where a.available is distinct from false
                order by n.key, a.store_id, cents
            )
            select key, min(cents) as min_cents, max(cents) as max_cents from shelf group by key order by key
            """;

    private final JdbcTemplate jdbc;

    private final RecentRanges recent = new RecentRanges(Clock.systemUTC());

    PriceRangeService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    PriceRangesDto ranges(PriceRangesRequest request) {
        PriceMetaDto meta = ImportedVersion.read(jdbc);
        Asked asked = new Asked(meta.version(), rebuiltAt(), sorted(request.keys(), CanonicalBarcode::of),
                sorted(request.chains(), chain -> chain.toLowerCase(Locale.ROOT)), sorted(request.cities(), city -> city));

        List<PriceRangeDto> items = recent.find(asked).orElseGet(() -> {
            List<PriceRangeDto> read = read(asked);
            recent.keep(asked, read);

            return read;
        });

        return new PriceRangesDto(items, meta);
    }

    // Product links change with a rebuild too, without a new import.
    private String rebuiltAt() {
        return jdbc.queryForObject("select max(rebuilt_at)::text from prices.search_state", String.class);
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
