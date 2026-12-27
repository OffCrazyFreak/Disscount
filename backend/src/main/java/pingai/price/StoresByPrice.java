package pingai.price;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.List;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import pingai.price.PriceDtos.MoneyDto;
import pingai.price.PriceDtos.PriceMetaDto;
import pingai.price.PriceDtos.StoresAtPriceDto;
import pingai.price.PriceDtos.StoresByPriceDto;
import pingai.shared.CanonicalBarcode;
import pingai.shared.errors.NotFoundException;

/** A product's price in every store. A popular one is in 6,294 stores at 86 different prices (dev, 2026-12-27). */
@Service
// One snapshot, so an import committing between the version read and the price query cannot mix two days.
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class StoresByPrice {

    // Materialized with the codes first, because the planner expects 2 rows here and otherwise pairs every store with
    // every chain. A store that sells the product under two codes answers with the cheaper one, as in PriceService.
    private static final String PRICES = """
            with codes as materialized (
                select cp.id, cp.chain_id from prices.product p
                join prices.chain_product cp on cp.product_id = p.id
                where p.key = any(?)
            ), sold as materialized (
                select codes.id, codes.chain_id, a.store_id, a.price_cents, nullif(a.special_cents, 0) as special_cents
                from codes join prices.current_price a on a.chain_product_id = codes.id
                where a.available is distinct from false
            ), cheapest as (
                select distinct on (store_id) * from sold order by store_id, least(price_cents, special_cents), id
            )
            select c.code as chain, (select max(d.data_date) from prices.chain_day d where d.chain_id = c.id) as price_date,
                   o.price_cents, o.special_cents, array_agg(st.code order by st.code) as stores
            from cheapest o
            join prices.store st on st.id = o.store_id
            join prices.chain c on c.id = o.chain_id
            group by c.id, c.code, o.price_cents, o.special_cents
            order by c.code, least(o.price_cents, o.special_cents), o.price_cents
            """;

    private final JdbcTemplate jdbc;

    StoresByPrice(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 404 for an unknown product; a known one that no store offers now answers without prices. */
    public StoresByPriceDto of(String key) {
        PriceMetaDto meta = ImportedVersion.read(jdbc);
        String asked = CanonicalBarcode.of(key);
        ProductLinks.Linked linked = ProductLinks.resolve(jdbc, new String[] {asked}).get(asked);
        String[] members = linked.members().toArray(String[]::new);
        Boolean isKnown = jdbc.queryForObject("select exists (select 1 from prices.product where key = any(?))",
                Boolean.class, (Object) members);

        if (!Boolean.TRUE.equals(isKnown)) throw new NotFoundException("error.price.productNotFound");

        List<StoresAtPriceDto> prices = jdbc.query(PRICES, (rs, row) -> atPrice(rs), (Object) members);

        return new StoresByPriceDto(asked, linked.canonicalKey(), prices, meta);
    }

    private static StoresAtPriceDto atPrice(ResultSet rs) throws SQLException {
        long special = rs.getLong("special_cents");
        MoneyDto specialPrice = rs.wasNull() ? null : MoneyDto.euro(special);

        return new StoresAtPriceDto(rs.getString("chain"), rs.getObject("price_date", LocalDate.class),
                MoneyDto.euro(rs.getLong("price_cents")), specialPrice,
                List.of((String[]) rs.getArray("stores").getArray()));
    }
}
