package pingai.price.ranges;

import java.util.List;

import pingai.price.PriceDtos.MoneyDto;
import pingai.price.PriceDtos.PriceMetaDto;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The /v1/price-ranges shapes: what each product costs at least and at most in the chosen towns. */
final class PriceRangeDtos {

    private PriceRangeDtos() {}

    /** One page of search results, the most the web app asks for; so many town names do not fit in an address. */
    public record PriceRangesRequest(@NotNull @Size(min = 1, max = 100) List<@NotBlank @Size(max = 50) String> keys,
                                     @NotNull @Size(min = 1, max = 50) List<@NotBlank @Size(max = 50) String> chains,
                                     @NotNull @Size(min = 1, max = 1_000) List<@NotBlank @Size(max = 100) String> cities) {}

    /** A product's lowest and highest shelf price over the stores asked for, under the key it was asked for, a barcode without leading zeros. */
    public record PriceRangeDto(String productKey, MoneyDto minPrice, MoneyDto maxPrice) {}

    /** Products no store in those towns sells are left out. */
    public record PriceRangesDto(List<PriceRangeDto> items, PriceMetaDto meta) {}
}
