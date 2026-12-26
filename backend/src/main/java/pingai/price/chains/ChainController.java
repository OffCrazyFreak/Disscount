package pingai.price.chains;

import pingai.price.KeptAnswers;
import pingai.price.PricePageSlots;
import pingai.price.chains.ChainDtos.ChainsDto;
import pingai.price.chains.ChainDtos.FreshnessDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/v1")
@Tag(name = "Prices", description = "Current store prices from the daily cijene.dev archives")
class ChainController {

    private final ChainService chains;

    private final PricePageSlots slots;

    private final KeptAnswers kept;

    ChainController(ChainService chains, PricePageSlots slots, KeptAnswers kept) {
        this.chains = chains;
        this.slots = slots;
        this.kept = kept;
    }

    @Operation(summary = "Every chain with its newest day of prices and how many stores and prices that day holds")
    @GetMapping("/chains")
    public ResponseEntity<ChainsDto> chains(HttpServletRequest request) {
        return slots.plainReads.run(() -> kept.of(request, chains.chains()));
    }

    @Operation(summary = "Whether prices are current, and each chain's newest day, for the public status page")
    @GetMapping("/freshness")
    public ResponseEntity<FreshnessDto> freshness() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(slots.plainReads.run(chains::freshness));
    }
}
