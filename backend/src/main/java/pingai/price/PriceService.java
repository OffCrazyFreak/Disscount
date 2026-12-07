package pingai.price;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;

import pingai.price.PriceDtos.ChainPriceDto;
import pingai.price.PriceDtos.MoneyDto;
import pingai.price.PriceDtos.OfferDto;
import pingai.price.PriceDtos.OfferStoreDto;
import pingai.price.PriceDtos.OffersDto;
import pingai.price.PriceDtos.PriceMetaDto;
import pingai.price.PriceDtos.PriceProductDto;
import pingai.shared.CanonicalBarcode;
import pingai.shared.errors.NotFoundException;
import pingai.shared.errors.ServiceUnavailableException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Current prices from the worker's prices schema (docs/PRICE-WORKER.md), answering as cijene.dev's /v1/prices and
 * /v1/products/{ean} do (service/db/psql.py): each chain's newest imported day, prices a store flags unavailable left
 * out, and a zero special price read as none.
 */
@Service
// One snapshot, so an import committing between the version read and the price query cannot mix two days.
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
class PriceService {

    // Each chain's prices are as of the newest day its file arrived, as cijene.dev dates them.
    private static final String SHOWN = """
            with shown as (select chain_id, max(data_date) as price_date from prices.chain_day group by chain_id)
            """;

    private static final String OFFERS = SHOWN + """
            select p.key, c.code as chain, st.code as store, st.type, st.address, st.city, st.zipcode, s.price_date,
                   a.price_cents, nullif(a.special_cents, 0) as special_cents
            from prices.product p
            join prices.chain_product cp on cp.product_id = p.id
            join prices.current_price a on a.chain_product_id = cp.id
            join prices.store st on st.id = a.store_id
            join prices.chain c on c.id = cp.chain_id
            join shown s on s.chain_id = c.id
            where p.key = any(?) and a.available is distinct from false
              and (cardinality(?::text[]) = 0 or c.code = any(?))
              and (?::text is null or strpos(lower(st.city), lower(?)) > 0)
            order by p.key, c.code, st.code, cp.id
            """;

    // One entry per chain product with prices; the chain's lowest-id product names them all, as cijene.dev keeps one.
    private static final String CHAINS = SHOWN + """
            , priced as (
                select cp.id, cp.chain_id,
                       least(a.price_cents, coalesce(nullif(a.special_cents, 0), a.price_cents)) as cents
                from prices.chain_product cp
                join prices.current_price a on a.chain_product_id = cp.id
                where cp.product_id = ? and a.available is distinct from false
            ), named as (
                select distinct on (chain_id) chain_id, code, name, brand, category, unit, quantity
                from prices.chain_product where product_id = ? order by chain_id, id
            )
            select c.code as chain, n.code, n.name, n.brand, n.category, n.unit, n.quantity, s.price_date,
                   min(v.cents) as min_cents, max(v.cents) as max_cents, round(avg(v.cents)) as avg_cents
            from priced v
            join named n on n.chain_id = v.chain_id
            join prices.chain c on c.id = v.chain_id
            join shown s on s.chain_id = v.chain_id
            where cardinality(?::text[]) = 0 or c.code = any(?)
            group by v.id, c.code, n.code, n.name, n.brand, n.category, n.unit, n.quantity, s.price_date
            order by c.code, v.id
            """;

    private final JdbcTemplate jdbc;

    PriceService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 404 only when none of the products is known, as cijene.dev answers; known products without prices give none. */
    public OffersDto offers(Collection<String> keys, Collection<String> chains, String city) {
        PriceMetaDto meta = importedMeta();
        String[] canonical = keys.stream().map(CanonicalBarcode::of).distinct().toArray(String[]::new);
        Integer known = jdbc.queryForObject("select count(*) from prices.product where key = any(?)", Integer.class,
                (Object) canonical);

        if (known == null || known == 0) throw new NotFoundException("error.price.productNotFound");

        String[] chainCodes = lowerCase(chains);
        List<OfferDto> items = jdbc.query(OFFERS, (rs, row) -> offer(rs), canonical, chainCodes, chainCodes, city, city);

        return new OffersDto(items, meta);
    }

    /** 404 when the product is unknown or no chain has a price for it. */
    public PriceProductDto product(String key, Collection<String> chains) {
        PriceMetaDto meta = importedMeta();
        String canonical = CanonicalBarcode.of(key);
        List<Long> ids = jdbc.queryForList("select id from prices.product where key = ?", Long.class, canonical);

        if (ids.isEmpty()) throw new NotFoundException("error.price.productNotFound");

        String[] chainCodes = lowerCase(chains);
        List<ChainPriceDto> priced = jdbc.query(CHAINS, (rs, row) -> chainPrice(rs), ids.getFirst(), ids.getFirst(),
                chainCodes, chainCodes);

        if (priced.isEmpty()) throw new NotFoundException("error.price.productNotFound");

        return new PriceProductDto(canonical, ProductTitle.name(priced), ProductTitle.brand(priced), priced, meta);
    }

    /** 503 before the worker's first import, so the Next server keeps asking cijene.dev until this environment has prices. */
    private PriceMetaDto importedMeta() {
        List<String> versions = jdbc.queryForList("""
                select to_char(data_date, 'YYYY-MM-DD') || '|' || to_char(updated at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
                from prices.archive_version order by data_date desc, updated desc limit 1
                """, String.class);

        if (versions.isEmpty()) throw new ServiceUnavailableException("error.price.notImported");

        return new PriceMetaDto(versions.getFirst());
    }

    private static String[] lowerCase(Collection<String> chains) {
        List<String> codes = new ArrayList<>();

        for (String chain : chains) {
            if (!chain.isBlank()) codes.add(chain.strip().toLowerCase(Locale.ROOT));
        }

        return codes.toArray(String[]::new);
    }

    private static OfferDto offer(ResultSet rs) throws SQLException {
        long special = rs.getLong("special_cents");
        MoneyDto specialPrice = rs.wasNull() ? null : MoneyDto.euro(special);
        OfferStoreDto store = new OfferStoreDto(rs.getString("store"), rs.getString("type"), rs.getString("address"),
                rs.getString("city"), rs.getString("zipcode"));

        return new OfferDto(rs.getString("key"), rs.getString("chain"), store, rs.getObject("price_date", LocalDate.class),
                MoneyDto.euro(rs.getLong("price_cents")), specialPrice);
    }

    private static ChainPriceDto chainPrice(ResultSet rs) throws SQLException {
        return new ChainPriceDto(rs.getString("chain"), rs.getString("code"), rs.getString("name"), rs.getString("brand"),
                rs.getString("category"), rs.getString("unit"), rs.getString("quantity"),
                MoneyDto.euro(rs.getLong("min_cents")), MoneyDto.euro(rs.getLong("max_cents")),
                MoneyDto.euro(rs.getLong("avg_cents")), rs.getObject("price_date", LocalDate.class));
    }
}
