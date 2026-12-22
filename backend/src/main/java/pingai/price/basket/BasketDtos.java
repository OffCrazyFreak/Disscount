package pingai.price.basket;

import java.util.List;

import pingai.price.PriceDtos.MoneyDto;
import pingai.price.PriceDtos.OfferStoreDto;
import pingai.price.PriceDtos.PriceMetaDto;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The /v1/basket-plans shapes (#277): where a whole list costs least near a position, in one store or two. */
public final class BasketDtos {

    private BasketDtos() {}

    public record BasketItemRequest(@NotBlank @Size(max = 50) String key,
                                    @NotNull @DecimalMin("0.001") @DecimalMax("999") Double amount) {}

    /** The position travels in the body, so it never lands in a URL or an access log; it is never logged or stored. */
    public record BasketPlanRequest(@NotNull @Size(min = 1, max = BasketService.MAX_ITEMS) List<@Valid @NotNull BasketItemRequest> items,
                                    @Schema(nullable = true) @Size(max = 50) List<@NotBlank @Size(max = 50) String> chains,
                                    @NotNull @DecimalMin("42") @DecimalMax("47") Double lat,
                                    @NotNull @DecimalMin("13") @DecimalMax("20") Double lon,
                                    @NotNull @DecimalMin("0.1") @DecimalMax("50") Double radiusKm) {}

    /** One asked key a store carries: its lowest unit price there and that price times the amount. */
    public record BasketLineDto(String key, MoneyDto unitPrice, MoneyDto total) {}

    /** One store's total for the items it carries, line by line; missingKeys are the asked keys it has no price for. */
    public record BasketStoreDto(String chain, OfferStoreDto store, int itemsFound, MoneyDto total, List<BasketLineDto> lines,
                                 List<String> missingKeys) {}

    /** One stop of a split, with the asked keys to buy there. */
    public record BasketStopDto(String chain, OfferStoreDto store, List<String> keys, MoneyDto subtotal) {}

    /** Two stores that together beat the best single store on the items it carries, by saving. */
    public record BasketSplitDto(List<BasketStopDto> stops, MoneyDto total, MoneyDto saving, double savingPercent) {}

    /** Stores ranked by items found, then total, then distance; split is null when no second store is worth the stop. */
    public record BasketPlanDto(int itemCount, List<BasketStoreDto> stores, @Schema(nullable = true) BasketSplitDto split,
                                PriceMetaDto meta) {}
}
