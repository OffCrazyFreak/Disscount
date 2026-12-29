package pingai.price.search;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

import pingai.price.PriceDtos.SearchFacetsDto;
import pingai.price.PriceDtos.SearchResultDto;
import pingai.price.PriceDtos.SearchVersionDto;
import pingai.price.KeptAnswers;
import pingai.price.PricePageSlots;
import pingai.shared.errors.BadRequestException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Public product search for the Next server over the internal network (price platform plan, step 5 D and E). */
@RestController
@RequestMapping("/v1")
@Tag(name = "Prices", description = "Current store prices from the daily cijene.dev archives")
class ProductSearchController {

    static final int MAX_QUERY_LENGTH = 100;
    static final int MAX_PAGE_SIZE = 100;
    static final int MAX_PAGE = 50;

    // The search table changes only when the worker imports a new archive version.
    static final CacheControl FIVE_MINUTES = CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic();

    private final ProductSearchService search;

    private final PricePageSlots slots;

    private final KeptAnswers kept;

    ProductSearchController(ProductSearchService search, PricePageSlots slots, KeptAnswers kept) {
        this.search = search;
        this.slots = slots;
        this.kept = kept;
    }

    @Operation(summary = "Products matching a text, best match first")
    @Parameter(name = "city", in = ParameterIn.QUERY, description = "Exact town for price sorting, repeated for each town",
            array = @ArraySchema(schema = @Schema(type = "string")))
    @GetMapping("/search")
    public ResponseEntity<SearchResultDto> search(
            @Parameter(description = "Words of a product name, a brand or a type, or a barcode") @RequestParam String q,
            @Parameter(description = "Comma-separated chain codes") @RequestParam(required = false) String chains,
            @Parameter(description = "Comma-separated aisle ids; a match fits any aisle or type") @RequestParam(required = false) String aisles,
            @Parameter(description = "Comma-separated product type ids") @RequestParam(required = false) String types,
            @Parameter(description = "best, price_asc, price_desc, unit_price or name") @RequestParam(defaultValue = "best") String sort,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "24") int size,
            @Parameter(hidden = true) @RequestParam MultiValueMap<String, String> parameters,
            HttpServletRequest request) {
        requireQuery(q);
        if (page < 0 || page > MAX_PAGE || size < 1 || size > MAX_PAGE_SIZE) throw new BadRequestException("error.search.page");

        ProductSearchService.SearchSort order = sort(sort);
        List<String> cities = parameters.getOrDefault("city", List.of());
        if (cities.size() > 1000 || cities.stream().anyMatch(city -> city.isBlank() || city.length() > 50)) {
            throw new BadRequestException("error.search.page");
        }

        List<String> selected = commaList(chains);
        boolean local = ScopedSearchPrices.applies(order, !selected.isEmpty(), cities);
        return slots.search(local, () -> kept.of(request, search.search(q, selected,
                narrowing(aisles, types, parameters), order, page, size, cities)));
    }

    @Operation(summary = "The aisles, types and brands of a search's matches, each counted under the other filters")
    @GetMapping("/search/facets")
    public ResponseEntity<SearchFacetsDto> facets(
            @Parameter(description = "Words of a product name, a brand or a type, or a barcode") @RequestParam String q,
            @Parameter(description = "Comma-separated chain codes") @RequestParam(required = false) String chains,
            @Parameter(description = "Comma-separated aisle ids; a match fits any aisle or type") @RequestParam(required = false) String aisles,
            @Parameter(description = "Comma-separated product type ids") @RequestParam(required = false) String types,
            @Parameter(hidden = true) @RequestParam MultiValueMap<String, String> parameters,
            HttpServletRequest request) {
        requireQuery(q);

        return slots.searchFacets.run(() -> slots.searches.run(() -> kept.of(request,
                search.facets(q, commaList(chains), narrowing(aisles, types, parameters)))));
    }

    @Operation(summary = "When the search table was last rebuilt, so a client drops search results cached before it")
    @GetMapping("/search/version")
    public ResponseEntity<SearchVersionDto> version() {
        return ResponseEntity.ok().cacheControl(CacheControl.noCache()).body(slots.plainReads.run(search::version));
    }

    static ProductSearchService.SearchSort sort(String value) {
        try {
            return ProductSearchService.SearchSort.valueOf(value.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException unknown) {
            throw new BadRequestException("error.search.sort");
        }
    }

    private static void requireQuery(String q) {
        if (q.isBlank() || q.length() > MAX_QUERY_LENGTH) throw new BadRequestException("error.search.query");
    }

    // Read raw, one brand per parameter, because a brand may hold a comma, on which a List parameter would split it.
    private static SearchNarrowing narrowing(String aisles, String types, MultiValueMap<String, String> parameters) {
        return new SearchNarrowing(commaList(aisles), commaList(types), parameters.getOrDefault("brand", List.of()));
    }

    private static List<String> commaList(String value) {
        if (value == null) return List.of();

        return Arrays.stream(value.split(",")).map(String::strip).filter(part -> !part.isEmpty()).toList();
    }
}
