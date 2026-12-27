package pingai.price;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

import pingai.price.PriceDtos.MoneyDto;
import pingai.price.PriceDtos.OfferDto;
import pingai.price.PriceDtos.OfferStoreDto;
import pingai.price.PriceDtos.OffersDto;
import pingai.price.PriceDtos.PriceMetaDto;
import pingai.shared.CanonicalBarcode;
import pingai.shared.errors.BadRequestException;
import pingai.shared.errors.NotFoundException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Every store's current price from the worker's prices schema (docs/PRICE-WORKER.md), answering as cijene.dev's
 * /v1/prices does (service/db/psql.py): each chain's newest imported day, prices a store flags unavailable left
 * out, and a zero special price read as none.
 */
@Service
// One snapshot, so an import committing between the version read and the price query cannot mix two days.
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class PriceService {

    // Each chain's prices are as of the newest day its file arrived, as cijene.dev dates them.
    private static final String SHOWN = """
            with shown as (select chain_id, max(data_date) as price_date from prices.chain_day group by chain_id)
            """;

    // The box keeps the distance formula to stores that can be inside the radius. Its degrees use the formula's own
    // Earth radius (111.195 km a degree) and the circle's northern edge, where a degree of longitude is shortest.
    private static final String OFFERS = SHOWN + """
            , asked as (select ?::float8 as lat, ?::float8 as lon, ?::float8 as radius_km)
            , here as (
                select lat, lon, radius_km, radius_km / 111.195 as dlat,
                       radius_km / (111.195 * cos(radians(abs(lat) + radius_km / 111.195))) as dlon
                from asked
            )
            -- A store that sells the product under two codes, often its old and new barcode, answers with the cheaper one.
            select distinct on (m.key, c.code, st.code)
                   m.key, c.code as chain, st.code as store, st.type, st.address, st.city, st.zipcode, st.lat, st.lon,
                   d.km as distance_km, s.price_date, a.price_cents, nullif(a.special_cents, 0) as special_cents
            from unnest(?::text[], ?::text[]) as m(key, member)
            join prices.product p on p.key = m.member
            join prices.chain_product cp on cp.product_id = p.id
            join prices.current_price a on a.chain_product_id = cp.id
            -- Always true, but it lets the planner pair each store near the position only with its own chain's products.
            join prices.store st on st.id = a.store_id and st.chain_id = cp.chain_id
            join prices.chain c on c.id = cp.chain_id
            join shown s on s.chain_id = c.id
            cross join here h
            cross join lateral (
                -- least() skips nulls, so without the guard a missing position or pin would read as half the Earth.
                select case when h.lat is null or st.lat is null then null else 2 * 6371.0088 * asin(least(1, sqrt(
                    power(sin(radians(st.lat - h.lat) / 2), 2)
                    + cos(radians(h.lat)) * cos(radians(st.lat)) * power(sin(radians(st.lon - h.lon) / 2), 2)))) end as km
            ) d
            where a.available is distinct from false
              and (cardinality(?::text[]) = 0 or c.code = any(?))
              and (?::text is null or strpos(lower(st.city), lower(?)) > 0)
              and (h.lat is null or (st.lat between h.lat - h.dlat and h.lat + h.dlat
                                     and st.lon between h.lon - h.dlon and h.lon + h.dlon
                                     and d.km <= h.radius_km))
            order by m.key, c.code, st.code, least(a.price_cents, nullif(a.special_cents, 0)), cp.id
            limit ?
            """;

    private final JdbcTemplate jdbc;

    // Reads rows in batches, because the driver otherwise holds the whole raw answer next to the objects made from it.
    private final JdbcTemplate batched;

    private final int maxOffers;

    private final int maxNearbyOffers;

    // An answer sits whole in memory here and in the web server; docs/INFRASTRUCTURE.md has the measured sizes.
    PriceService(JdbcTemplate jdbc, @Value("${prices.max-offers:300000}") int maxOffers,
                 @Value("${prices.max-nearby-offers:160000}") int maxNearbyOffers) {
        this.jdbc = jdbc;
        this.batched = new JdbcTemplate(Objects.requireNonNull(jdbc.getDataSource()));
        this.batched.setFetchSize(5_000);
        this.maxOffers = maxOffers;
        this.maxNearbyOffers = maxNearbyOffers;
    }

    /** A position and radius that limit offers to stores near it; the position is never logged or stored. */
    public record Near(double lat, double lon, double radiusKm) {

        // Three decimals, about 100 m: enough for a radius in kilometres, and no finer than the owner allowed (#870).
        public Near {
            lat = Math.round(lat * 1000) / 1000.0;
            lon = Math.round(lon * 1000) / 1000.0;
        }
    }

    /**
     * Each asked key answers with the prices of every key linked to its product. 404 only when none of the products is
     * known, as cijene.dev answers; known products without prices give none.
     */
    public OffersDto offers(Collection<String> keys, Collection<String> chains, String city) {
        return offers(keys, chains, city, null);
    }

    public OffersDto offers(Collection<String> keys, Collection<String> chains, String city, Near near) {
        PriceMetaDto meta = ImportedVersion.read(jdbc);
        String[] canonical = keys.stream().map(CanonicalBarcode::of).distinct().toArray(String[]::new);
        Map<String, ProductLinks.Linked> linked = ProductLinks.resolve(jdbc, canonical);
        ProductLinks.Pairs pairs = ProductLinks.pairs(linked);
        Integer known = jdbc.queryForObject("select count(*) from prices.product where key = any(?)", Integer.class,
                (Object) pairs.members());

        if (known == null || known == 0) throw new NotFoundException("error.price.productNotFound");

        String[] chainCodes = lowerCase(chains);
        Double lat = near == null ? null : near.lat();
        Double lon = near == null ? null : near.lon();
        Double radius = near == null ? null : near.radiusKm();
        int limit = near == null ? maxOffers : maxNearbyOffers;
        Map<OfferStoreDto, OfferStoreDto> stores = new HashMap<>();
        List<OfferDto> items = batched.query(OFFERS, (rs, row) -> offer(rs, linked, stores), lat, lon, radius, pairs.asked(),
                pairs.members(), chainCodes, chainCodes, city, city, limit + 1);

        if (items.size() > limit) throw new BadRequestException("error.price.tooManyOffers");

        return new OffersDto(items, meta);
    }

    private static String[] lowerCase(Collection<String> chains) {
        List<String> codes = new ArrayList<>();

        for (String chain : chains) {
            if (!chain.isBlank()) codes.add(chain.strip().toLowerCase(Locale.ROOT));
        }

        return codes.toArray(String[]::new);
    }

    // A store repeats for every product it sells, so equal stores share one object.
    private static OfferDto offer(ResultSet rs, Map<String, ProductLinks.Linked> linked,
                                  Map<OfferStoreDto, OfferStoreDto> stores) throws SQLException {
        long special = rs.getLong("special_cents");
        MoneyDto specialPrice = rs.wasNull() ? null : MoneyDto.euro(special);
        OfferStoreDto read = new OfferStoreDto(rs.getString("store"), rs.getString("type"), rs.getString("address"),
                rs.getString("city"), rs.getString("zipcode"), rs.getObject("lat", Double.class),
                rs.getObject("lon", Double.class), rs.getObject("distance_km", Double.class));

        OfferStoreDto store = stores.computeIfAbsent(read, same -> same);
        String key = rs.getString("key");

        return new OfferDto(key, linked.get(key).canonicalKey(), rs.getString("chain"), store, rs.getObject("price_date", LocalDate.class),
                MoneyDto.euro(rs.getLong("price_cents")), specialPrice);
    }
}
