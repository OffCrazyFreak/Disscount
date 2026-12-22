package pingai.price;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

import pingai.price.PriceDtos.SearchResultDto;
import pingai.price.PriceDtos.SearchVersionDto;
import pingai.shared.errors.BadRequestException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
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

    ProductSearchController(ProductSearchService search, PricePageSlots slots) {
        this.search = search;
        this.slots = slots;
    }

    @Operation(summary = "Products matching a text, best match first, with facets by aisle and product type")
    @GetMapping("/search")
    public ResponseEntity<SearchResultDto> search(
            @Parameter(description = "Words of a product name, a brand or a type, or a barcode") @RequestParam String q,
            @Parameter(description = "Comma-separated chain codes") @RequestParam(required = false) String chains,
            @Parameter(description = "best, price_asc, price_desc, unit_price or name") @RequestParam(defaultValue = "best") String sort,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "24") int size) {
        if (q.isBlank() || q.length() > MAX_QUERY_LENGTH) throw new BadRequestException("error.search.query");
        if (page < 0 || page > MAX_PAGE || size < 1 || size > MAX_PAGE_SIZE) throw new BadRequestException("error.search.page");

        ProductSearchService.SearchSort order = sort(sort);

        return ResponseEntity.ok().cacheControl(FIVE_MINUTES)
                .body(slots.searches.run(() -> search.search(q, commaList(chains), order, page, size)));
    }

    @Operation(summary = "When the search table was last rebuilt, so a client drops search results cached before it")
    @GetMapping("/search/version")
    public ResponseEntity<SearchVersionDto> version() {
        return ResponseEntity.ok().cacheControl(CacheControl.noCache()).body(search.version());
    }

    static ProductSearchService.SearchSort sort(String value) {
        try {
            return ProductSearchService.SearchSort.valueOf(value.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException unknown) {
            throw new BadRequestException("error.search.sort");
        }
    }

    private static List<String> commaList(String value) {
        if (value == null) return List.of();

        return Arrays.stream(value.split(",")).map(String::strip).filter(part -> !part.isEmpty()).toList();
    }
}
