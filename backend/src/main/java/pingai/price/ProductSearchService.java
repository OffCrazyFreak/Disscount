package pingai.price;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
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
 * or its start, all words as written, all words with the last as a prefix, any word), each word in its Croatian lemma,
 * then the query's product type and its aisle, then how many chains sell it.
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
                            when s.document @@ to_tsquery('prices.hr', ?) then 2
                            when s.document @@ to_tsquery('prices.hr', ?) then 3
                            else 4 end as tier
                from prices.search_product s
                where (s.key = ? or s.document @@ to_tsquery('prices.hr', ?))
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
        SearchCatalogue.Snapshot snapshot = catalogue.current();
        Map<String, List<String>> lemmas = new HashMap<>();
        SearchQuery query = SearchQuery.parse(text, snapshot.vocabulary(), catalogue.synonyms(), words -> {
            lemmas.putAll(lemmas(words));
            return lemmas.keySet();
        });

        if (query.isEmpty()) return new SearchResultDto(List.of(), 0, List.of(), List.of(), meta);

        Short[] chainIds = chainIds(chains);

        if (!chains.isEmpty() && chainIds.length == 0) return new SearchResultDto(List.of(), 0, List.of(), List.of(), meta);

        Object[] match = matchArguments(query, mainKey(query.key()), chainIds);
        List<String> typeWords = new ArrayList<>(query.words());

        for (String word : query.words()) typeWords.addAll(lemmas.getOrDefault(word, List.of()));

        Set<String> wanted = snapshot.typesFor(typeWords, query.folded());

        if (wanted.isEmpty()) wanted = votedType(match);

        // An unlabelled product counts as no fit, never as unknown, which a descending sort would put first.
        // Then the type's aisle, so chocolate milk comes before a milk jug for "mlijeko", then plain products before
        // special variants the query did not ask for. A name sort is alphabetical over the products with every word,
        // then over the rest.
        List<Object> arguments = new ArrayList<>(List.of(match));
        String order = "tier = 4, folded_name, key";

        if (sort != SearchSort.NAME) {
            order = "tier, coalesce(type_id = any(?), false) desc, coalesce(aisle_id = any(?), false) desc, ";
            arguments.add(wanted.toArray(String[]::new));
            arguments.add(snapshot.aislesOf(wanted).toArray(String[]::new));

            Optional<String> unasked = catalogue.variants().unasked(typeWords);

            if (unasked.isPresent()) {
                order += "folded_name ~ ?, ";
                arguments.add(unasked.get());
            }

            order += ORDER.get(sort) + ", key";
        }

        arguments.add(size);
        arguments.add((long) page * size);

        List<String> keys = jdbc.queryForList(MATCHES + "select key from hits order by " + order + " limit ? offset ?",
                String.class, arguments.toArray());
        Facets facets = facets(match);

        return new SearchResultDto(hits(keys), facets.total, facets.aisles, facets.types, meta);
    }

    private record Facets(long total, List<SearchFacetDto> aisles, List<SearchFacetDto> types) {}

    // The count and both facets in one pass over the matches.
    private Facets facets(Object[] match) {
        long[] total = {0};
        List<SearchFacetDto> aisles = new ArrayList<>();
        List<SearchFacetDto> types = new ArrayList<>();

        jdbc.query(MATCHES + """
                select grouping(aisle_id) as no_aisle, grouping(type_id) as no_type, aisle_id, type_id, count(*) as n
                from hits group by grouping sets ((aisle_id), (type_id), ()) order by n desc, aisle_id, type_id
                """, rs -> {
            boolean byAisle = rs.getInt("no_aisle") == 0;
            boolean byType = rs.getInt("no_type") == 0;
            long count = rs.getLong("n");

            String aisle = rs.getString("aisle_id");
            String type = rs.getString("type_id");

            if (byAisle && aisle != null) aisles.add(new SearchFacetDto(aisle, count));
            if (byType && type != null) types.add(new SearchFacetDto(type, count));
            if (!byAisle && !byType) total[0] = count;
        }, match);

        return new Facets(total[0], aisles, types);
    }

    // The words the Croatian dictionary knows, each with its lemmas: "kruhovi" is "kruh".
    private Map<String, List<String>> lemmas(List<String> words) {
        Map<String, List<String>> lemmas = new HashMap<>();

        jdbc.query("""
                select word, ts_lexize('prices.hr_folded', word) as lemmas from unnest(?::text[]) word
                where ts_lexize('prices.hr_folded', word) is not null
                """, rs -> {
            lemmas.put(rs.getString("word"), List.of((String[]) rs.getArray("lemmas").getArray()));
        }, (Object) words.toArray(String[]::new));

        return lemmas;
    }

    // A barcode linked under another product finds that product.
    private String mainKey(String key) {
        if (key == null) return "";

        return ProductLinks.resolve(jdbc, new String[] {key}).get(key).canonicalKey();
    }

    private Object[] matchArguments(SearchQuery query, String key, Short[] chainIds) {
        String like = query.folded().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + " %";
        String exact = query.words().isEmpty() ? "" : query.allExact();
        String all = query.words().isEmpty() ? "" : query.allWords();
        String any = query.words().isEmpty() ? "" : query.anyWord();

        return new Object[] {key, query.folded(), like, exact, all, key, any, chainIds, chainIds};
    }

    // When no type's own words name the query, the best text matches can: "kava" finds mostly coffee.
    private Set<String> votedType(Object[] match) {
        List<String> types = jdbc.queryForList(MATCHES + """
                select type_id from hits where tier <= 3 and type_id is not null
                order by tier, cardinality(chain_ids) desc, stores desc, key limit %d
                """.formatted(VOTE_POOL), String.class, match);
        Map<String, Integer> votes = new HashMap<>();

        for (String type : types) votes.merge(type, 1, Integer::sum);

        return votes.entrySet().stream()
                .filter(vote -> types.size() >= VOTE_MIN && vote.getValue() >= VOTE_SHARE * types.size())
                .map(Map.Entry::getKey).collect(Collectors.toSet());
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
