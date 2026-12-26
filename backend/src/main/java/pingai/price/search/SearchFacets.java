package pingai.price.search;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import pingai.price.PriceDtos.SearchAisleFacetDto;
import pingai.price.PriceDtos.SearchBrandFacetDto;
import pingai.price.PriceDtos.SearchFacetsDto;
import pingai.price.PriceDtos.SearchTypeFacetDto;
import org.springframework.jdbc.core.JdbcTemplate;

/** Counts a search's matches by aisle, type and brand in one pass, each filter counted under the other one. */
final class SearchFacets {

    // "set" matches 3,428 brands, more than a dropdown can hold; the rest are found by typing the brand in the search.
    static final int MAX_BRANDS = 500;

    private static final String COUNTS = """
            select grouping(brand_key) = 0 as by_brand, grouping(type_id) = 0 as by_type, aisle_id, type_id,
                   mode() within group (order by brand) as brand,
                   count(*) filter (where fits_brand) as in_category, count(*) filter (where fits_category) as in_brand
            from (select aisle_id, type_id, brand, lower(brand) as brand_key,
            """ + SearchNarrowing.FITS_CATEGORY + " as fits_category, " + SearchNarrowing.FITS_BRAND + """
             as fits_brand from hits) narrowed
            group by grouping sets ((aisle_id), (aisle_id, type_id), (brand_key))
            order by count(*) desc, aisle_id, type_id, brand_key
            """;

    private SearchFacets() {}

    static SearchFacetsDto read(JdbcTemplate jdbc, String matches, Object[] match, SearchNarrowing narrowing) {
        Map<String, Long> aisles = new HashMap<>();
        Map<String, List<SearchTypeFacetDto>> types = new HashMap<>();
        List<SearchBrandFacetDto> brands = new ArrayList<>();
        List<Object> arguments = new ArrayList<>(List.of(match));
        arguments.addAll(narrowing.arguments());

        jdbc.query(matches + COUNTS, rs -> {
            String aisle = rs.getString("aisle_id");
            String type = rs.getString("type_id");
            String brand = rs.getString("brand");

            if (rs.getBoolean("by_brand")) {
                if (brand != null) brands.add(new SearchBrandFacetDto(brand, rs.getLong("in_brand")));
            } else if (aisle != null && !rs.getBoolean("by_type")) {
                aisles.put(aisle, rs.getLong("in_category"));
            } else if (aisle != null && type != null) {
                types.computeIfAbsent(aisle, id -> new ArrayList<>())
                        .add(new SearchTypeFacetDto(type, rs.getLong("in_category")));
            }
        }, arguments.toArray());

        List<SearchAisleFacetDto> shown = aisles.entrySet().stream()
                .map(aisle -> new SearchAisleFacetDto(aisle.getKey(), aisle.getValue(),
                        types.getOrDefault(aisle.getKey(), List.of())))
                .toList();

        return new SearchFacetsDto(mostFirst(shown), mostCommon(brands, narrowing.brands()));
    }

    private static List<SearchAisleFacetDto> mostFirst(List<SearchAisleFacetDto> aisles) {
        return aisles.stream()
                .map(aisle -> new SearchAisleFacetDto(aisle.id(), aisle.count(), aisle.types().stream()
                        .sorted((a, b) -> Long.compare(b.count(), a.count())).toList()))
                .sorted((a, b) -> a.count() == b.count() ? a.id().compareTo(b.id()) : Long.compare(b.count(), a.count()))
                .toList();
    }

    // A picked brand stays listed past the limit, so it can still be removed.
    private static List<SearchBrandFacetDto> mostCommon(List<SearchBrandFacetDto> brands, Collection<String> picked) {
        Set<String> kept = new HashSet<>();

        for (String brand : picked) kept.add(brand.toLowerCase(Locale.ROOT));

        List<SearchBrandFacetDto> sorted = brands.stream()
                .sorted((a, b) -> Long.compare(b.count(), a.count())).toList();
        List<SearchBrandFacetDto> shown = new ArrayList<>();

        for (SearchBrandFacetDto brand : sorted) {
            if (shown.size() < MAX_BRANDS || kept.contains(brand.name().toLowerCase(Locale.ROOT))) shown.add(brand);
        }

        return shown;
    }
}
