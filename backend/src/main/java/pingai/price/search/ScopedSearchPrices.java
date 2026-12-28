package pingai.price.search;

import java.util.List;

import pingai.price.search.ProductSearchService.SearchSort;

/** The same linked products and effective shelf prices as price ranges, before a search page is cut. */
final class ScopedSearchPrices {

    private static final String LOCAL = """
            , filtered as materialized (select * from hits where %s),
            places as materialized (
                select chain_id, array_agg(id) as ids from prices.store
                where btrim(city) = any(?::text[]) group by chain_id
            ), scoped as (
                select f.*, local_cents from filtered f
                left join catalogue.current_link main on main.member_key = f.key
                cross join lateral (
                    select min(least(g.price_cents, nullif(g.special_cents, 0))) as local_cents
                    from (
                        select coalesce(main.product_key, f.key) as member
                        union all
                        select l.member_key from catalogue.current_link l where l.product_key = coalesce(main.product_key, f.key)
                    ) m
                    join prices.product p on p.key = m.member
                    join prices.chain_product cp on cp.product_id = p.id
                    join prices.price_group g on g.chain_product_id = cp.id
                    %s
                    where (cardinality(?::smallint[]) = 0 or cp.chain_id = any(?::smallint[]))
                ) lowest where local_cents is not null
            )
            """;

    private ScopedSearchPrices() {}

    static boolean applies(SearchSort sort, boolean hasChains, List<String> cities) {
        return (sort == SearchSort.PRICE_ASC || sort == SearchSort.PRICE_DESC || sort == SearchSort.UNIT_PRICE)
                && (hasChains || !cities.isEmpty());
    }

    static String from(Short[] chains, List<String> cities, List<Object> arguments) {
        arguments.add(cities.toArray(String[]::new));
        arguments.add(chains);
        arguments.add(chains);
        String places = cities.isEmpty() ? ""
                : "join places on places.chain_id = cp.chain_id and g.store_ids && places.ids";
        return LOCAL.formatted(SearchNarrowing.FITS, places);
    }

    static String order(SearchSort sort) {
        return switch (sort) {
            case PRICE_ASC -> "local_cents, cardinality(chain_ids) desc";
            case PRICE_DESC -> "local_cents desc, cardinality(chain_ids) desc";
            case UNIT_PRICE -> "size_unit is null, count(*) over (partition by size_unit) desc, size_unit, "
                    + "case when local_cents / nullif(size_amount, 0) < 2000000000 "
                    + "then round(local_cents / nullif(size_amount, 0)) end, local_cents, cardinality(chain_ids) desc";
            default -> throw new IllegalArgumentException("Expected a price order");
        };
    }
}
