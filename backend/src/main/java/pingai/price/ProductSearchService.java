package pingai.price;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import pingai.price.PriceDtos.ChainPriceDto;
import pingai.price.PriceDtos.PriceMetaDto;
import pingai.price.PriceDtos.SearchFacetDto;
import pingai.price.PriceDtos.SearchHitDto;
import pingai.price.PriceDtos.SearchResultDto;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Product search over prices.search_product (price platform plan, step 5 D): match tiers (the exact key, the exact name
 * or its start, all words, any word), then the query's product type, then how many chains sell it.
 */
@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
class ProductSearchService {

    enum SearchSort { BEST, PRICE_ASC, PRICE_DESC, NAME }

    private static final String MATCHES = """
            with hits as (
                select s.*,
                       case when s.key = ? then 0
                            when s.folded_name = ? or s.folded_name like ? escape '\\' then 1
                            when s.document @@ to_tsquery('simple', ?) then 2
                            else 3 end as tier
                from prices.search_product s
                where (s.key = ? or s.document @@ to_tsquery('simple', ?))
                  and (cardinality(?::smallint[]) = 0 or s.chain_ids && ?::smallint[])
            )
            """;

    private static final Map<SearchSort, String> ORDER = Map.of(
            SearchSort.BEST, "cardinality(chain_ids) desc, stores desc",
            SearchSort.PRICE_ASC, "min_cents, cardinality(chain_ids) desc",
            SearchSort.PRICE_DESC, "min_cents desc, cardinality(chain_ids) desc",
            SearchSort.NAME, "folded_name");

    // A query's type by vote: this share of the best matches with a type, out of at least this many.
    private static final double VOTE_SHARE = 0.6;
    private static final int VOTE_MIN = 5;
    private static final int VOTE_POOL = 50;

    private final JdbcTemplate jdbc;
    private final SearchCatalogue catalogue;

    ProductSearchService(JdbcTemplate jdbc, SearchCatalogue catalogue) {
        this.jdbc = jdbc;
        this.catalogue = catalogue;
    }

    public SearchResultDto search(String text, Collection<String> chains, SearchSort sort, int page, int size) {
        PriceMetaDto meta = ImportedVersion.read(jdbc);
        SearchCatalogue.Snapshot snapshot = catalogue.at(meta.version());
        SearchQuery query = SearchQuery.parse(text, snapshot.vocabulary(), catalogue.synonyms());

        if (query.isEmpty()) return new SearchResultDto(List.of(), 0, List.of(), List.of(), meta);

        Short[] chainIds = chainIds(chains);

        if (!chains.isEmpty() && chainIds.length == 0) return new SearchResultDto(List.of(), 0, List.of(), List.of(), meta);
        Object[] match = matchArguments(query, chainIds);
        Set<String> wanted = snapshot.typesFor(query.words(), query.folded());

        if (wanted.isEmpty()) wanted = votedType(match);

        // An unlabelled product counts as no fit, never as unknown, which a descending sort would put first.
        // Then the type's aisle, so chocolate milk comes before a milk jug for "mlijeko".
        String order = "tier, coalesce(type_id = any(?), false) desc, coalesce(aisle_id = any(?), false) desc, "
                + ORDER.get(sort) + ", key";
        List<Object> arguments = new ArrayList<>(List.of(match));

        arguments.add(wanted.toArray(String[]::new));
        arguments.add(snapshot.aislesOf(wanted).toArray(String[]::new));

        arguments.add(size);
        arguments.add((long) page * size);

        List<String> keys = jdbc.queryForList(MATCHES + "select key from hits order by " + order + " limit ? offset ?",
                String.class, arguments.toArray());
        Long total = jdbc.queryForObject(MATCHES + "select count(*) from hits", Long.class, match);

        return new SearchResultDto(hits(keys), total == null ? 0 : total, facet("aisle_id", match),
                facet("type_id", match), meta);
    }

    private Object[] matchArguments(SearchQuery query, Short[] chainIds) {
        String key = query.key() == null ? "" : query.key();
        String like = query.folded().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + " %";
        String all = query.words().isEmpty() ? "" : query.allWords();
        String any = query.words().isEmpty() ? "" : query.anyWord();

        return new Object[] {key, query.folded(), like, all, key, any, chainIds, chainIds};
    }

    // When no type's own words name the query, the best text matches can: "kava" finds mostly coffee.
    private Set<String> votedType(Object[] match) {
        List<String> types = jdbc.queryForList(MATCHES + """
                select type_id from hits where tier <= 2 and type_id is not null
                order by tier, cardinality(chain_ids) desc, stores desc, key limit %d
                """.formatted(VOTE_POOL), String.class, match);
        Map<String, Integer> votes = new HashMap<>();

        for (String type : types) votes.merge(type, 1, Integer::sum);

        return votes.entrySet().stream()
                .filter(vote -> types.size() >= VOTE_MIN && vote.getValue() >= VOTE_SHARE * types.size())
                .map(Map.Entry::getKey).collect(Collectors.toSet());
    }

    private List<SearchFacetDto> facet(String column, Object[] match) {
        return jdbc.query(MATCHES + """
                select %1$s as id, count(*) as n from hits where %1$s is not null group by %1$s order by n desc, id
                """.formatted(column), (rs, row) -> new SearchFacetDto(rs.getString("id"), rs.getLong("n")), match);
    }

    private List<SearchHitDto> hits(List<String> keys) {
        if (keys.isEmpty()) return List.of();

        Map<String, SearchHitDto> byKey = new LinkedHashMap<>();
        Map<String, List<ChainPriceDto>> chains = SearchChainPrices.read(jdbc, keys);

        jdbc.query("select key, name, brand, type_id, aisle_id from prices.search_product where key = any(?)", rs -> {
            String key = rs.getString("key");

            byKey.put(key, new SearchHitDto(key, rs.getString("name"), rs.getString("brand"), rs.getString("type_id"),
                    rs.getString("aisle_id"), chains.getOrDefault(key, List.of())));
        }, (Object) keys.toArray(String[]::new));

        return keys.stream().map(byKey::get).filter(Objects::nonNull).toList();
    }

    private Short[] chainIds(Collection<String> chains) {
        if (chains.isEmpty()) return new Short[0];

        String[] codes = chains.stream().map(chain -> chain.strip().toLowerCase(Locale.ROOT)).toArray(String[]::new);

        return jdbc.queryForList("select id from prices.chain where code = any(?)", Short.class, (Object) codes)
                .toArray(Short[]::new);
    }
}
