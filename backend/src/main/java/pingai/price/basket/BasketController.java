package pingai.price.basket;

import pingai.price.PricePageSlots;
import pingai.price.basket.BasketDtos.BasketPlanDto;
import pingai.price.basket.BasketDtos.BasketPlanRequest;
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
class BasketController {

    private final BasketService baskets;

    private final PricePageSlots slots;

    BasketController(BasketService baskets, PricePageSlots slots) {
        this.baskets = baskets;
        this.slots = slots;
    }

    @Operation(summary = "Where a whole list costs least near a position, in one store or, when it pays, two")
    @PostMapping("/basket-plans")
    public ResponseEntity<BasketPlanDto> plan(@Valid @RequestBody BasketPlanRequest request) {
        // A position is personal, so neither a shared cache nor the browser keeps the answer.
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(slots.nearby.run(() -> baskets.plan(request)));
    }
}
