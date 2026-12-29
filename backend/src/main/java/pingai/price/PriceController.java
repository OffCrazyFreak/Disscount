package pingai.price;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;

import pingai.price.PriceDtos.NearbyOffersRequest;
import pingai.price.PriceDtos.OffersDto;
import pingai.price.PriceDtos.PriceHistoryDto;
import pingai.price.PriceDtos.PriceProductDto;
import pingai.price.PriceDtos.ProductsDto;
import pingai.price.PriceDtos.StoresByPriceDto;
import pingai.shared.ClientIp;
import pingai.shared.errors.BadRequestException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Public price reads for the Next server over the internal network; api.pingai.eu exposes them in plan step 7. */
@RestController
@RequestMapping("/v1")
@Tag(name = "Prices", description = "Current store prices from the daily cijene.dev archives")
class PriceController {

    // A whole shopping list fits, and 300 barcodes stay inside Tomcat's default 8 KB request line.
    static final int MAX_KEYS = 300;

    // What a visitor may ask for directly, as the web app's own route allows; the web server asks for whole lists.
    static final int MAX_PUBLIC_KEYS = 10;
    static final int MAX_PUBLIC_KEYS_IN_A_CITY = 100;

    // A shopping list of up to 100 products in one request; a longer one asks in pages.
    static final int MAX_LIST_KEYS = 100;

    private final PriceService prices;

    private final ProductLookup lookup;

    private final StoresByPrice storesByPrice;

    private final PriceHistoryService history;

    private final PricePageSlots slots;

    private final KeptAnswers kept;

    PriceController(PriceService prices, ProductLookup lookup, StoresByPrice storesByPrice, PriceHistoryService history,
                    PricePageSlots slots, KeptAnswers kept) {
        this.prices = prices;
        this.lookup = lookup;
        this.storesByPrice = storesByPrice;
        this.history = history;
        this.slots = slots;
        this.kept = kept;
    }

    @Operation(summary = "Each store's current price for the given products, optionally only some chains or one city")
    @GetMapping("/offers")
    public ResponseEntity<OffersDto> offers(
            @Parameter(description = "Comma-separated product keys: barcodes or chain:code") @RequestParam String keys,
            @Parameter(description = "Comma-separated chain codes") @RequestParam(required = false) String chains,
            @Parameter(description = "Part of the store's city name, any case") @RequestParam(required = false) String city,
            HttpServletRequest request) {
        List<String> productKeys = commaList(keys);

        if (productKeys.isEmpty() || productKeys.size() > MAX_KEYS) throw new BadRequestException("error.price.keys");

        String place = city == null || city.isBlank() ? null : city.strip();
        int maxPublicKeys = place == null ? MAX_PUBLIC_KEYS : MAX_PUBLIC_KEYS_IN_A_CITY;

        if (ClientIp.isFromOutside(request) && productKeys.size() > maxPublicKeys) {
            throw new BadRequestException("error.price.publicKeys");
        }

        List<String> chainCodes = commaList(chains);

        return slots.products.run(() -> kept.of(request, prices.offers(productKeys, chainCodes, place)));
    }

    @Operation(summary = "Each store's current price for the given products in stores within a radius of a position")
    @PostMapping("/offers/nearby")
    public ResponseEntity<OffersDto> nearbyOffers(@Valid @RequestBody NearbyOffersRequest request) {
        List<String> productKeys = request.keys().stream().map(String::strip).toList();
        List<String> chains = request.chains() == null ? List.of() : request.chains();
        var near = new PriceService.Near(request.lat(), request.lon(), request.radiusKm());

        // A position is personal, so neither a shared cache nor the browser keeps the answer.
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(slots.nearby.run(() -> prices.offers(productKeys, chains, null, near)));
    }

    @Operation(summary = "A product with each chain's lowest, highest and average current price, and no chains when no store offers it now")
    @GetMapping("/products/{key}")
    public ResponseEntity<PriceProductDto> product(
            @PathVariable String key,
            @Parameter(description = "Comma-separated chain codes") @RequestParam(required = false) String chains,
            HttpServletRequest request) {
        List<String> chainCodes = commaList(chains);

        return slots.products.run(() -> kept.of(request, lookup.product(key, chainCodes)));
    }

    @Operation(summary = "Up to 100 products as /v1/products/{key} gives one, for a shopping list or a watchlist in one request")
    @GetMapping("/products")
    public ResponseEntity<ProductsDto> productsByKeys(
            @Parameter(description = "Comma-separated product keys: barcodes or chain:code") @RequestParam String keys,
            HttpServletRequest request) {
        List<String> productKeys = commaList(keys);

        if (productKeys.isEmpty() || productKeys.size() > MAX_LIST_KEYS) {
            throw new BadRequestException("error.price.listKeys");
        }

        return slots.products.run(() -> kept.of(request, lookup.products(productKeys)));
    }

    @Operation(summary = "A product's current price in every store, the stores of a chain that ask the same price together")
    @GetMapping("/products/{key}/stores")
    public ResponseEntity<StoresByPriceDto> storesByPrice(@PathVariable String key, HttpServletRequest request) {
        return slots.products.run(() -> kept.of(request, storesByPrice.of(key)));
    }

    @Operation(summary = "Each chain's average, lowest and highest price of the given products from a day on, as change points")
    @GetMapping("/price-history")
    public ResponseEntity<PriceHistoryDto> priceHistory(
            @Parameter(description = "Comma-separated product keys: barcodes or chain:code") @RequestParam String keys,
            @Parameter(description = "The range's first day, Europe/Zagreb") @RequestParam LocalDate from,
            HttpServletRequest request) {
        List<String> productKeys = commaList(keys);

        if (productKeys.isEmpty() || productKeys.size() > MAX_LIST_KEYS) {
            throw new BadRequestException("error.price.listKeys");
        }

        return slots.histories.run(() -> kept.of(request, history.history(productKeys, from)));
    }

    private static List<String> commaList(String value) {
        if (value == null) return List.of();

        return Arrays.stream(value.split(",")).map(String::strip).filter(part -> !part.isEmpty()).toList();
    }
}
