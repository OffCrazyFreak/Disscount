package pingai.price.ranges;

import pingai.price.PricePageSlots;
import pingai.price.ranges.PriceRangeDtos.PriceRangesDto;
import pingai.price.ranges.PriceRangeDtos.PriceRangesRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/v1")
@Tag(name = "Prices", description = "Current store prices from the daily cijene.dev archives")
class PriceRangeController {

    private final PriceRangeService ranges;

    private final PricePageSlots slots;

    PriceRangeController(PriceRangeService ranges, PricePageSlots slots) {
        this.ranges = ranges;
        this.slots = slots;
    }

    @Operation(summary = "The lowest and highest price of each given product in the stores of whole towns")
    @PostMapping("/price-ranges")
    public ResponseEntity<PriceRangesDto> ranges(@Valid @RequestBody PriceRangesRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(slots.products.run(() -> ranges.ranges(request)));
    }
}
