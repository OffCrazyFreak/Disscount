package pingai.price.search;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import pingai.price.ImportedVersion;
import pingai.price.PriceDtos.AisleFirstProductsDto;
import pingai.price.PriceDtos.CategoriesDto;
import pingai.price.PriceDtos.CategoryAisleDto;
import pingai.price.PriceDtos.CategoryProductsDto;
import pingai.price.PriceDtos.CategoryTypeDto;
import pingai.price.PriceDtos.FirstProductsDto;
import pingai.price.PriceDtos.PriceMetaDto;
import pingai.price.PriceDtos.ProductTaxonomyDto;
import pingai.price.PriceDtos.SearchHitDto;
import pingai.price.ProductLinks;
import pingai.price.ProductPlacements;
import pingai.price.search.ProductSearchService.SearchSort;
import pingai.price.SearchRebuild;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Category pages from the search table (price platform plan, step 5, PR 7): our taxonomy's aisles and types, each listing
 * the products whose label is checked or a sure guess, which the worker marks type_sure when it rebuilds the table. The
 * best order is the worker's type_rank and aisle_rank (worker/src/search/ranks.ts).
 */
@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
class CategoryService {

    // The worker numbers each type's listed products from 1, so the last number is the count; counting took 23 s on dev.
    private static final String TREE = """
            select a.id as aisle_id, a.name_hr as aisle_hr, a.name_en as aisle_en,
                   t.id as type_id, t.name_hr as type_hr, t.name_en as type_en, coalesce((
                       select max(s.type_rank) from prices.search_product s where s.type_id = t.id and s.type_sure
                   ), 0) as products
            from catalogue.aisle a
            join catalogue.product_type t on t.aisle_id = a.id
            order by a.position, a.id, t.position, t.id
            """;

    // Asked per aisle, so each reads only its own first rows of the index.
    private static final String FIRST_KEYS = """
            select s.key from unnest(?::text[]) with ordinality as aisle(id, n)
            cross join lateral (
                select key, aisle_rank from prices.search_product
                where type_sure and aisle_id = aisle.id order by aisle_rank, key limit ?
            ) s
            order by aisle.n, s.aisle_rank, s.key
            """;

    private record Tree(String version, List<CategoryAisleDto> aisles) {

        Optional<CategoryAisleDto> aisle(String id) {
            return aisles.stream().filter(aisle -> aisle.id().equals(id)).findFirst();
        }
    }

    private final JdbcTemplate jdbc;
    private volatile Tree tree;

    CategoryService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public CategoriesDto categories() {
        PriceMetaDto meta = ImportedVersion.read(jdbc);

        return new CategoriesDto(tree().aisles(), meta);
    }

    /** Empty for an aisle we do not have, or a type outside it. */
    public Optional<CategoryProductsDto> products(String aisleId, String typeId, SearchSort sort, int page, int size) {
        PriceMetaDto meta = ImportedVersion.readGrouped(jdbc);
        Optional<CategoryAisleDto> aisle = tree().aisle(aisleId);

        if (aisle.isEmpty()) return Optional.empty();

        Optional<CategoryTypeDto> type = typeId == null ? Optional.empty()
                : aisle.get().types().stream().filter(candidate -> candidate.id().equals(typeId)).findFirst();

        if (typeId != null && type.isEmpty()) return Optional.empty();

        String where = typeId == null ? "type_sure and aisle_id = ?" : "type_sure and type_id = ?";
        String id = typeId == null ? aisleId : typeId;
        String order = sort != SearchSort.BEST ? sort.orderFor(jdbc) : typeId == null ? "aisle_rank" : "type_rank";
        List<String> keys = jdbc.queryForList(
                "select key from prices.search_product where " + where + " order by " + order + ", key limit ? offset ?",
                String.class, id, size, (long) page * size);
        // A type's count in the tree comes from the same rows; an aisle's follows the taxonomy, which can move ahead.
        long total = type.isPresent() ? type.get().products() : productsIn(aisleId);

        return Optional.of(new CategoryProductsDto(SearchHits.read(jdbc, keys), total, meta));
    }

    /** An aisle that lists no product has no items. */
    public FirstProductsDto firstProducts(int size) {
        PriceMetaDto meta = ImportedVersion.readGrouped(jdbc);
        List<String> aisles = tree().aisles().stream().map(CategoryAisleDto::id).toList();
        List<String> keys = jdbc.queryForList(FIRST_KEYS, String.class, aisles.toArray(String[]::new), size);
        Map<String, List<SearchHitDto>> byAisle = SearchHits.read(jdbc, keys).stream()
                .collect(Collectors.groupingBy(SearchHitDto::aisleId));

        return new FirstProductsDto(aisles.stream()
                .map(id -> new AisleFirstProductsDto(id, byAisle.getOrDefault(id, List.of()))).toList(), meta);
    }

    private long productsIn(String aisleId) {
        Long total = jdbc.queryForObject(
                "select max(aisle_rank) from prices.search_product where aisle_id = ? and type_sure", Long.class, aisleId);

        return total == null ? 0 : total;
    }

    /** Empty when no checked label or sure guess places the product. */
    public Optional<ProductTaxonomyDto> productCategory(String key) {
        String main = ProductLinks.resolve(jdbc, new String[] {key}).get(key).canonicalKey();

        return ProductPlacements.of(jdbc, main);
    }

    private Tree tree() {
        String version = SearchRebuild.version(jdbc);
        Tree current = tree;

        if (current != null && current.version().equals(version)) return current;

        return load(version);
    }

    // One request counts a new rebuild's products while the others wait, instead of each counting them.
    private synchronized Tree load(String version) {
        Tree current = tree;

        if (current != null && current.version().equals(version)) return current;

        Map<String, List<Row>> byAisle = new LinkedHashMap<>();

        jdbc.query(TREE, rs -> {
            byAisle.computeIfAbsent(rs.getString("aisle_id"), id -> new ArrayList<>()).add(new Row(
                    rs.getString("aisle_hr"), rs.getString("aisle_en"), rs.getString("type_id"), rs.getString("type_hr"),
                    rs.getString("type_en"), rs.getLong("products")));
        });

        Set<String> aisleSlugs = new HashSet<>();
        List<CategoryAisleDto> aisles = new ArrayList<>();

        byAisle.forEach((id, rows) -> {
            Set<String> typeSlugs = new HashSet<>();
            List<CategoryTypeDto> types = rows.stream().map(row -> new CategoryTypeDto(row.typeId(),
                    slug(row.typeHr(), typeSlugs), row.typeHr(), row.typeEn(), row.products())).toList();
            Row first = rows.getFirst();

            aisles.add(new CategoryAisleDto(id, slug(first.aisleHr(), aisleSlugs), first.aisleHr(), first.aisleEn(),
                    rows.stream().mapToLong(Row::products).sum(), types));
        });

        Tree loaded = new Tree(version, List.copyOf(aisles));
        tree = loaded;

        return loaded;
    }

    private record Row(String aisleHr, String aisleEn, String typeId, String typeHr, String typeEn, long products) {}

    // The Croatian name, unique among those taken: a second aisle or type of the same name gets a number.
    private static String slug(String nameHr, Set<String> taken) {
        String slug = String.join("-", SearchFolding.words(SearchFolding.fold(nameHr)));
        String unique = slug;

        for (int n = 2; taken.contains(unique); n++) unique = slug + "-" + n;

        taken.add(unique);

        return unique;
    }
}
