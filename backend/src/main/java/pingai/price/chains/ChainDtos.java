package pingai.price.chains;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import pingai.price.PriceDtos.PriceMetaDto;
import io.swagger.v3.oas.annotations.media.Schema;

/** The chains and how fresh their prices are. */
public final class ChainDtos {

    private ChainDtos() {}

    /** A chain's newest imported day: how many store prices and stores its file held, and when upstream published it. */
    public record ChainSummaryDto(String chain, LocalDate priceDate, int prices, int stores, Instant publishedAt) {}

    public record ChainsDto(List<ChainSummaryDto> items, PriceMetaDto meta) {}

    public record ChainFreshnessDto(String chain, LocalDate priceDate, boolean stale) {}

    /** `ok` while the newest day of any chain is under 2 days old; a chain that skips a Sunday is only marked itself. */
    public record FreshnessDto(@Schema(allowableValues = {"ok", "stale"}) String status,
                               @Schema(nullable = true, description = "The newest day of any chain") LocalDate priceDate,
                               List<ChainFreshnessDto> chains) {}
}
