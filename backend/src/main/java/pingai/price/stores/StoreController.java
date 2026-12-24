package pingai.price.stores;

import java.time.Duration;

import pingai.price.PricePageSlots;
import pingai.price.stores.StoreDtos.CompactStoreHoursDto;
import pingai.price.stores.StoreDtos.StoreDirectoryDto;
import pingai.price.stores.StoreDtos.StoreHoursRowsDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The store directory and opening hours for the map, the chain pages and the sitemap. */
@RestController
@RequestMapping("/v1")
@Tag(name = "Prices", description = "Current store prices from the daily cijene.dev archives")
class StoreController {

    // Pins change at most once a day, when the worker looks them up.
    private static final CacheControl ONE_HOUR = CacheControl.maxAge(Duration.ofHours(1)).cachePublic();

    private final StoreDirectoryService stores;

    private final StoreHoursService hours;

    private final PricePageSlots slots;

    StoreController(StoreDirectoryService stores, StoreHoursService hours, PricePageSlots slots) {
        this.stores = stores;
        this.hours = hours;
        this.slots = slots;
    }

    @Operation(summary = "Every store in the price files with its map pin, phone and where the pin came from")
    @GetMapping("/stores")
    public ResponseEntity<StoreDirectoryDto> stores() {
        return ResponseEntity.ok().cacheControl(ONE_HOUR).body(slots.storeLists.run(stores::directory));
    }

    @Operation(summary = "Every store's opening hours and announced Sunday or holiday hours, as the worker crawled them")
    @GetMapping("/store-hours")
    public ResponseEntity<StoreHoursRowsDto> storeHours() {
        StoreHoursRowsDto body = slots.storeLists.run(hours::hours);

        // A partial first fill must not sit in a cache for an hour.
        return ResponseEntity.ok().cacheControl(body.complete() ? ONE_HOUR : CacheControl.noStore()).body(body);
    }

    @Operation(summary = "The opening hours in the web app's small form, as docs/STORE-HOURS.md describes it")
    @ApiResponse(responseCode = "200", content = @Content(schema = @Schema(implementation = CompactStoreHoursDto.class)))
    @GetMapping(value = "/store-hours/compact", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> compactStoreHours() {
        StoreHoursService.CompactHours body = slots.storeLists.run(hours::compact);

        return ResponseEntity.ok().cacheControl(body.complete() ? ONE_HOUR : CacheControl.noStore()).body(body.json());
    }
}
