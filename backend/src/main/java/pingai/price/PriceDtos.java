package pingai.price;

import java.time.LocalDate;
import java.util.List;

import io.swagger.v3.oas.annotations.media.Schema;

/** The /v1 price shapes: money in cents with its currency, lists as objects, dates as Europe/Zagreb days. */
public final class PriceDtos {

    private PriceDtos() {}

    public record MoneyDto(long amountCents, String currency) {

        static MoneyDto euro(long cents) {
            return new MoneyDto(cents, "EUR");
        }
    }

    /** The archive version the answer comes from, as `<data date>|<updated, UTC>`; null before the first import. */
    public record PriceMetaDto(@Schema(nullable = true) String version) {}

    public record OfferStoreDto(String code, @Schema(nullable = true) String type, @Schema(nullable = true) String address,
                                @Schema(nullable = true) String city, @Schema(nullable = true) String zipcode) {}

    /** One store's price for one product; priceDate is the newest day its chain's file arrived. */
    public record OfferDto(String productKey, String chain, OfferStoreDto store, LocalDate priceDate, MoneyDto regularPrice,
                           @Schema(nullable = true) MoneyDto specialPrice) {}

    public record OffersDto(List<OfferDto> items, PriceMetaDto meta) {}

    /** One chain product's prices over the chain's stores: the lower of the regular and the special price per store. */
    public record ChainPriceDto(String chain, String code, @Schema(nullable = true) String name,
                                @Schema(nullable = true) String brand, @Schema(nullable = true) String category,
                                @Schema(nullable = true) String unit, @Schema(nullable = true) String quantity,
                                MoneyDto minPrice, MoneyDto maxPrice, MoneyDto avgPrice, LocalDate priceDate) {}

    /** Name and brand come from the chains' own names until the catalogue has its own (plan, step 5). */
    public record PriceProductDto(String key, @Schema(nullable = true) String name, @Schema(nullable = true) String brand,
                                  List<ChainPriceDto> chains, PriceMetaDto meta) {}
}
