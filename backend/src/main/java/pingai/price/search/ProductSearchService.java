package pingai.price.search;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import pingai.price.ImportedVersion;
import pingai.price.PriceDtos.PriceMetaDto;
import pingai.price.PriceDtos.SearchFacetsDto;
import pingai.price.PriceDtos.SearchResultDto;
import pingai.price.PriceDtos.SearchVersionDto;
import pingai.price.ProductLinks;
import pingai.price.SearchRebuild;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Product search over prices.search_product (price platform plan, step 5 D): match tiers (the exact key, the exact name
 * or its start, all words as written, all words with the last as a prefix, any word when too few products hold them all), each word in its Croatian lemma,
 * then the query's product type and its aisle, then how many chains sell it.
 */
@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
class ProductSearchService {

    /** The order within a match tier; category pages list in the same orders. */
    enum SearchSort {
        BEST("cardinality(chain_ids) desc, stores desc"),
        PRICE_ASC("min_cents, cardinality(chain_ids) desc"),
        PRICE_DESC("min_cents desc, cardinality(chain_ids) desc"),
        // The matches' most common unit first, so per-piece and per-kg cents never mix; unsized last (owner, 2026-12-13).
        UNIT_PRICE("size_unit is null, count(*) over (partition by size_unit) desc, size_unit, min_unit_cents, min_cents,"
                + " cardinality(chain_ids) desc"),
        NAME("folded_name");

        final String order;

        SearchSort(String order) {
            this.order = order;
        }
    }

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
                  and (cardinality(?::smallint[]) = 0 or s.chain_ids && ?::smallint[])%s
            )
            """;

    // A page of products with every word is enough; with fewer, products with only some of the words follow.
    private static final int ENOUGH_FULL_MATCHES = 24;

    private static final String FULL_MATCHES = """
            select count(*) from (
                select 1 from prices.search_product s
                where (s.key = ? or s.document @@ to_tsquery('prices.hr', ?))
                  and (cardinality(?::smallint[]) = 0 or s.chain_ids && ?::smallint[])%s
                limit %d
            ) full_match
            """;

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

    /** Changes with every rebuild of the search table, so a client can tell its cached results are older. */
    public SearchVersionDto version() {
        return SearchRebuild.read(jdbc);
    }

    /** The aisles, types and brands a search can be narrowed to, counted over every match in the asked chains. */
    public SearchFacetsDto facets(String text, Collection<String> chains, SearchNarrowing narrowing) {
        ImportedVersion.read(jdbc);
        SearchRequirements requirements = SearchRequirements.parse(text);
        SearchQuery query = parse(requirements.text(), catalogue.current(), new HashMap<>());
        Short[] chainIds = chainIds(chains);

        if (matchesNothing(query, chains, chainIds)) return new SearchFacetsDto(List.of(), List.of());

        Matches match = matches(query, requirements, chainIds);
        return SearchFacets.read(jdbc, match.sql(), match.arguments(), narrowing);
    }

    public SearchResultDto search(String text, Collection<String> chains, SearchNarrowing narrowing, SearchSort sort,
                                  int page, int size, List<String> cities) {
        PriceMetaDto meta = ImportedVersion.readGrouped(jdbc);
        SearchCatalogue.Snapshot snapshot = catalogue.current();
        Map<String, List<String>> lemmas = new HashMap<>();
        SearchRequirements requirements = SearchRequirements.parse(text);
        SearchQuery query = parse(requirements.text(), snapshot, lemmas);
        Short[] chainIds = chainIds(chains);

        if (matchesNothing(query, chains, chainIds)) return new SearchResultDto(List.of(), 0, meta);

        boolean local = ScopedSearchPrices.applies(sort, chainIds.length > 0, cities);
        // Only the live offers include every published price for retired and newly linked codes.
        Matches match = matches(query, requirements, local ? new Short[0] : chainIds);
        List<String> typeWords = new ArrayList<>(query.words());

        for (String word : query.words()) typeWords.addAll(lemmas.getOrDefault(word, List.of()));

        Set<String> typeNames = snapshot.typeNamesIn(typeWords, query.folded());
        Set<String> named = snapshot.typesNamed(typeNames);
        Set<String> wanted = named.isEmpty() ? votedType(match) : named;

        // An unlabelled product counts as no fit, never as unknown, which a descending sort would put first.
        // Then the type's aisle, so chocolate milk comes before a milk jug for "mlijeko". A name sort is alphabetical
        // over the products with every word, then over the rest.
        List<Object> filtered = new ArrayList<>(List.of(match.arguments()));
        filtered.addAll(narrowing.arguments());

        String prefix = match.sql();
        String source = "hits where " + SearchNarrowing.FITS;
        if (local) {
            prefix += ScopedSearchPrices.from(chainIds, cities, filtered);
            source = "scoped";
        }
        List<Object> arguments = new ArrayList<>(filtered);
        String order = "tier = 4, folded_name, key";

        if (sort != SearchSort.NAME) {
            order = SearchCompatibility.order(text, query, snapshot.aislesOf(named), narrowing, arguments)
                    + tierOrder(query, typeNames, wanted, snapshot, arguments)
                    + "coalesce(type_id = any(?), false) desc, coalesce(aisle_id = any(?), false) desc, ";
            arguments.add(wanted.toArray(String[]::new));
            arguments.add(snapshot.aislesOf(wanted).toArray(String[]::new));

            List<String> unasked = snapshot.variants().unasked(typeWords).stream()
                    .filter(variant -> !SearchClaims.requested(variant, requirements)).toList();

            if (!unasked.isEmpty()) {
                order += "variants && ?::text[], ";
                arguments.add(unasked.toArray(String[]::new));
            }

            SearchSort ranking = local && sort == SearchSort.UNIT_PRICE && !SearchRebuild.read(jdbc).current()
                    ? SearchSort.PRICE_ASC : sort;
            order += (local ? ScopedSearchPrices.order(ranking) : sort.order) + ", key";
        }

        arguments.add(size);
        arguments.add((long) page * size);

        record Hit(String key, long total) {}
        List<Hit> hits = jdbc.query(prefix + "select key, count(*) over () from " + source
                + " order by " + order + " limit ? offset ?",
                (row, index) -> new Hit(row.getString(1), row.getLong(2)), arguments.toArray());
        List<String> keys = hits.stream().map(Hit::key).toList();
        long total = hits.isEmpty() ? 0 : hits.getFirst().total();
        if (hits.isEmpty() && page > 0) {
            total = jdbc.queryForObject(prefix + "select count(*) from " + source, Long.class, filtered.toArray());
        }

        return new SearchResultDto(SearchHits.read(jdbc, keys), total, meta);
    }

    // Collects the lemmas of the query's words on the way, for finding the type they name.
    private SearchQuery parse(String text, SearchCatalogue.Snapshot snapshot, Map<String, List<String>> lemmas) {
        return SearchQuery.parse(text, snapshot.vocabulary(), catalogue.synonyms(), words -> {
            lemmas.putAll(lemmas(words));
            return lemmas.keySet();
        });
    }

    private static boolean matchesNothing(SearchQuery query, Collection<String> chains, Short[] chainIds) {
        return query.isEmpty() || (!chains.isEmpty() && chainIds.length == 0);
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

    private record Matches(String sql, Object[] arguments) {}

    private Matches matches(SearchQuery query, SearchRequirements requirements, Short[] chainIds) {
        String key = mainKey(query.key());
        List<Object> constraints = new ArrayList<>();
        String predicate = requirements.predicate(constraints);
        String like = query.folded().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + " %";
        String exact = query.words().isEmpty() ? "" : query.allExact();
        String all = query.words().isEmpty() ? "" : query.allWords();
        String any = query.words().isEmpty() ? "" : query.anyWord();
        // An explicit requirement must never relax the remaining product words to an any-word match.
        String matching = requirements.needsAllWords() || any.equals(all) || hasEnoughFullMatches(key, all, chainIds, predicate, constraints)
                ? all : any;

        List<Object> args = new ArrayList<>(List.of(key, query.folded(), like, exact, all, key, matching, chainIds, chainIds));
        args.addAll(constraints);
        return new Matches(MATCHES.formatted(predicate), args.toArray());
    }

    // Before the aisle, type and brand filters, so the results, their total and the filter counts agree.
    private boolean hasEnoughFullMatches(String key, String all, Short[] chainIds, String predicate,
                                         List<Object> constraints) {
        List<Object> arguments = new ArrayList<>(List.of(key, all, chainIds, chainIds));
        arguments.addAll(constraints);
        Integer found = jdbc.queryForObject(FULL_MATCHES.formatted(predicate, ENOUGH_FULL_MATCHES), Integer.class,
                arguments.toArray());

        return found != null && found >= ENOUGH_FULL_MATCHES;
    }

    // When no type's own words name the query, the best text matches can: "kava" finds mostly coffee.
    private Set<String> votedType(Matches match) {
        List<String> types = jdbc.queryForList(match.sql() + """
                select type_id from hits where tier <= 3 and type_id is not null
                order by tier, cardinality(chain_ids) desc, stores desc, key limit %d
                """.formatted(VOTE_POOL), String.class, match.arguments());
        Map<String, Integer> votes = new HashMap<>();

        for (String type : types) votes.merge(type, 1, Integer::sum);

        return votes.entrySet().stream()
                .filter(vote -> types.size() >= VOTE_MIN && vote.getValue() >= VOTE_SHARE * types.size())
                .map(Map.Entry::getKey).collect(Collectors.toSet());
    }

    // "Piletina i povrće" is dog food and chicken is sold as "Pileća prsa", so starting with the query is no lead by itself.
    private static String tierOrder(SearchQuery query, Set<String> typeNames, Set<String> wanted,
                                    SearchCatalogue.Snapshot snapshot, List<Object> arguments) {
        String folded = query.folded();

        if (!typeNames.isEmpty()) {
            arguments.add(folded);
            // One word is how shops name a kind of dog food too; a longer name typed in full means that product.
            arguments.add(!folded.contains(" "));
            arguments.add(snapshot.typesMentioning(typeNames).toArray(String[]::new));

            return "case when tier = 1 and (folded_name <> ? or (type_sure and ?)) and not coalesce(type_id = any(?), false)"
                    + " then 2 else tier end, ";
        }

        List<String> brand = snapshot.brands().getOrDefault(folded, List.of());

        if (wanted.isEmpty() && !brand.isEmpty()) {
            arguments.add(brand.toArray(String[]::new));

            // A supplier's own label sits in one chain: one writes ZVIJEZDA as the brand of its Christmas stars.
            return "case when tier = 0 then 0 when coalesce(brand = any(?), false)"
                    + " then case when tier = 1 and cardinality(chain_ids) > 1 then 1 else 2 end else tier + 2 end, ";
        }

        return "tier, ";
    }

    private Short[] chainIds(Collection<String> chains) {
        if (chains.isEmpty()) return new Short[0];

        String[] codes = chains.stream().map(chain -> chain.strip().toLowerCase(Locale.ROOT)).toArray(String[]::new);

        return jdbc.queryForList("select id from prices.chain where code = any(?)", Short.class, (Object) codes)
                .toArray(Short[]::new);
    }
}
