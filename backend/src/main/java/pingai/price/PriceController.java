package pingai.price;

import java.time.Duration;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;

import pingai.price.PriceDtos.OffersDto;
import pingai.price.PriceDtos.PriceHistoryDto;
import pingai.price.PriceDtos.PriceProductDto;
import pingai.price.PriceDtos.StoreDirectoryDto;
import pingai.price.PriceDtos.StoreHoursRowsDto;
import pingai.shared.errors.BadRequestException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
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

    // A shopping list of up to 100 products in one request; a longer one asks in pages.
    static final int MAX_HISTORY_KEYS = 100;

    // Prices change at most every half hour, when the worker imports a new archive version.
    private static final CacheControl FIVE_MINUTES = CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic();

    // Pins change at most once a day, when the worker looks them up.
    private static final CacheControl ONE_HOUR = CacheControl.maxAge(Duration.ofHours(1)).cachePublic();

    private final PriceService prices;

    private final PriceHistoryService history;

    private final StoreDirectoryService stores;

    private final StoreHoursService hours;

    PriceController(PriceService prices, PriceHistoryService history, StoreDirectoryService stores,
                    StoreHoursService hours) {
        this.prices = prices;
        this.history = history;
        this.stores = stores;
        this.hours = hours;
    }

    @Operation(summary = "Every store in the price files with its map pin, phone and where the pin came from")
    @GetMapping("/stores")
    public ResponseEntity<StoreDirectoryDto> stores() {
        return ResponseEntity.ok().cacheControl(ONE_HOUR).body(stores.directory());
    }

    @Operation(summary = "Every store's opening hours and announced Sunday or holiday hours, as the worker crawled them")
    @GetMapping("/store-hours")
    public ResponseEntity<StoreHoursRowsDto> storeHours() {
        StoreHoursRowsDto body = hours.hours();

        // A partial first fill must not sit in a cache for an hour.
        return ResponseEntity.ok().cacheControl(body.complete() ? ONE_HOUR : CacheControl.noStore()).body(body);
    }

    @Operation(summary = "Each store's current price for the given products, optionally only some chains or one city")
    @GetMapping("/offers")
    public ResponseEntity<OffersDto> offers(
            @Parameter(description = "Comma-separated product keys: barcodes or chain:code") @RequestParam String keys,
            @Parameter(description = "Comma-separated chain codes") @RequestParam(required = false) String chains,
            @Parameter(description = "Part of the store's city name, any case") @RequestParam(required = false) String city) {
        List<String> productKeys = commaList(keys);

        if (productKeys.isEmpty() || productKeys.size() > MAX_KEYS) throw new BadRequestException("error.price.keys");

        String place = city == null || city.isBlank() ? null : city.strip();

        return ResponseEntity.ok().cacheControl(FIVE_MINUTES).body(prices.offers(productKeys, commaList(chains), place));
    }

    @Operation(summary = "A product with each chain's lowest, highest and average current price, and no chains when no store offers it now")
    @GetMapping("/products/{key}")
    public ResponseEntity<PriceProductDto> product(
            @PathVariable String key,
            @Parameter(description = "Comma-separated chain codes") @RequestParam(required = false) String chains) {
        return ResponseEntity.ok().cacheControl(FIVE_MINUTES).body(prices.product(key, commaList(chains)));
    }

    @Operation(summary = "Each chain's average, lowest and highest price of the given products from a day on, as change points")
    @GetMapping("/price-history")
    public ResponseEntity<PriceHistoryDto> priceHistory(
            @Parameter(description = "Comma-separated product keys: barcodes or chain:code") @RequestParam String keys,
            @Parameter(description = "The range's first day, Europe/Zagreb") @RequestParam LocalDate from) {
        List<String> productKeys = commaList(keys);

        if (productKeys.isEmpty() || productKeys.size() > MAX_HISTORY_KEYS) {
            throw new BadRequestException("error.price.historyKeys");
        }

        return ResponseEntity.ok().cacheControl(FIVE_MINUTES).body(history.history(productKeys, from));
    }

    private static List<String> commaList(String value) {
        if (value == null) return List.of();

        return Arrays.stream(value.split(",")).map(String::strip).filter(part -> !part.isEmpty()).toList();
    }
}
