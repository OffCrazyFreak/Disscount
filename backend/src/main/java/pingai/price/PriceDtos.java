package pingai.price;

import java.time.LocalDate;
import java.util.List;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The /v1 price shapes: money in cents with its currency, lists as objects, dates as Europe/Zagreb days. */
public final class PriceDtos {

    private PriceDtos() {}

    public record MoneyDto(long amountCents, String currency) {

        public static MoneyDto euro(long cents) {
            return new MoneyDto(cents, "EUR");
        }
    }

    /** The archive version the answer comes from, as `<data date>|<updated, UTC>`. */
    public record PriceMetaDto(String version) {}

    /** lat and lon are the store's pin, null while it has none; distanceKm is set only on a nearby request. */
    public record OfferStoreDto(String code, @Schema(nullable = true) String type, @Schema(nullable = true) String address,
                                @Schema(nullable = true) String city, @Schema(nullable = true) String zipcode,
                                @Schema(nullable = true) Double lat, @Schema(nullable = true) Double lon,
                                @Schema(nullable = true) Double distanceKm) {}

    /** Offers in stores within radiusKm of a position, sent in the body so it never lands in a URL or an access log. */
    public record NearbyOffersRequest(@NotNull @Size(min = 1, max = PriceController.MAX_KEYS)
                                      List<@NotBlank @Size(max = 50) String> keys,
                                      @Schema(nullable = true) @Size(max = 50) List<@NotBlank @Size(max = 50) String> chains,
                                      @NotNull @DecimalMin("42") @DecimalMax("47") Double lat,
                                      @NotNull @DecimalMin("13") @DecimalMax("20") Double lon,
                                      @NotNull @DecimalMin("0.1") @DecimalMax("50") Double radiusKm) {}

    /**
     * One store's price for one product, under the key it was asked for; canonicalKey is the main key of the product the
     * key is linked to, the key itself when it has no link. priceDate is the newest day its chain's file arrived.
     */
    public record OfferDto(String productKey, String canonicalKey, String chain, OfferStoreDto store, LocalDate priceDate, MoneyDto regularPrice,
                           @Schema(nullable = true) MoneyDto specialPrice) {}

    public record OffersDto(List<OfferDto> items, PriceMetaDto meta) {}

    /** A chain's stores that ask the same price for a product, by their codes; `/v1/stores` says where each one is. */
    public record StoresAtPriceDto(String chain, LocalDate priceDate, MoneyDto regularPrice,
                                   @Schema(nullable = true) MoneyDto specialPrice, List<String> stores) {}

    /** One product's prices in every store, each price once; `productKey` is the key that was asked for. */
    public record StoresByPriceDto(String productKey, String canonicalKey, List<StoresAtPriceDto> prices, PriceMetaDto meta) {}

    /** A chain's prices over its stores and its codes for the product: the lower of the regular and the special price. */
    public record ChainPriceDto(String chain, String code, @Schema(nullable = true) String name,
                                @Schema(nullable = true) String brand, @Schema(nullable = true) String category,
                                @Schema(nullable = true) String unit, @Schema(nullable = true) String quantity,
                                MoneyDto minPrice, MoneyDto maxPrice, MoneyDto avgPrice, LocalDate priceDate) {}

    /**
     * A chain's price of a product over its stores from this day until the next point: the average, lowest and highest
     * of each store's lower regular or special price. No prices and 0 stores means the chain stopped selling it.
     */
    public record HistoryPointDto(LocalDate date, @Schema(nullable = true) MoneyDto avgPrice,
                                  @Schema(nullable = true) MoneyDto minPrice, @Schema(nullable = true) MoneyDto maxPrice,
                                  int stores) {}

    /** The first point is the chain's price on the range's first day, when it had one. */
    public record ChainHistoryDto(String chain, List<HistoryPointDto> points) {}

    public record ProductHistoryDto(String key, String canonicalKey, List<ChainHistoryDto> chains) {}

    /** Days in the range, from the chain's first file on, with no file from the chain or only a partial one. */
    public record ChainCoverageDto(String chain, List<LocalDate> missingDates) {}

    /**
     * Products with no history at all are left out; one whose chains all stopped selling before the range keeps a point
     * without price. The range lies within the days any chain's file arrived.
     */
    public record PriceHistoryDto(LocalDate from, LocalDate to, List<ProductHistoryDto> items,
                                  List<ChainCoverageDto> coverage, PriceMetaDto meta) {}

    /**
     * Name and brand come from the chains' own names until the catalogue has its own (plan, step 5); aisle and type are
     * where the category pages list it, so lists group it the same way.
     */
    public record PriceProductDto(String key, String canonicalKey, @Schema(nullable = true) String name, @Schema(nullable = true) String brand,
                                  @Schema(nullable = true) String aisleId, @Schema(nullable = true) String typeId,
                                  @Schema(nullable = true, description = "Pack size in kg, l, kom or m") String quantity,
                                  @Schema(nullable = true, allowableValues = {"kg", "l", "kom", "m"}) String unit,
                                  List<ChainPriceDto> chains, PriceMetaDto meta) {}

    /** The product of one asked key, null where a lookup of that key alone would answer 404. */
    public record AskedProductDto(String askedKey, @Schema(nullable = true) PriceProductDto product) {}

    public record ProductsDto(List<AskedProductDto> items, PriceMetaDto meta) {}

    /**
     * A product found by a search, under its main key, with each chain's prices as on its product page, and the aisle
     * and type only where its category pages list it.
     */
    public record SearchHitDto(String key, String name, @Schema(nullable = true) String brand,
                               @Schema(nullable = true) String typeId, @Schema(nullable = true) String aisleId,
                               @Schema(nullable = true, description = "Pack size in kg, l, kom or m") String quantity,
                               @Schema(nullable = true, allowableValues = {"kg", "l", "kom", "m"}) String unit,
                               List<ChainPriceDto> chains) {}

    /** One page of matches, best first, with the count over every match. */
    public record SearchResultDto(List<SearchHitDto> items, long total, PriceMetaDto meta) {}

    /** How many of all the search's matches have this product type. */
    public record SearchTypeFacetDto(String id, long count) {}

    /** How many of all the search's matches are in this aisle, with its types, most matches first. */
    public record SearchAisleFacetDto(String id, long count, List<SearchTypeFacetDto> types) {}

    /** How many of all the search's matches carry this brand, in its most common spelling. */
    public record SearchBrandFacetDto(String name, long count) {}

    /** What a search can be narrowed to; an aisle or brand the other filter rules out stays, at zero. */
    public record SearchFacetsDto(List<SearchAisleFacetDto> aisles, List<SearchBrandFacetDto> brands) {}

    /** When the worker last rebuilt the search table, or "none"; not current while a newer import waits for its rebuild. */
    public record SearchVersionDto(String rebuiltAt, boolean current) {}

    /** A product type and how many products its category page lists: checked labels and sure guesses only. */
    public record CategoryTypeDto(String id, String slug, String nameHr, String nameEn, long products) {}

    /** An aisle, its products the sum of its types', with its types in shop order. */
    public record CategoryAisleDto(String id, String slug, String nameHr, String nameEn, long products,
                                   List<CategoryTypeDto> types) {}

    /** Every aisle in shop order; the slug is the Croatian name in lower case without diacritics, hyphenated. */
    public record CategoriesDto(List<CategoryAisleDto> aisles, PriceMetaDto meta) {}

    /** One page of an aisle's or type's products, sold in most chains first, with the count over all of them. */
    public record CategoryProductsDto(List<SearchHitDto> items, long total, PriceMetaDto meta) {}

    /** An aisle's first products, sold in most chains first. */
    public record AisleFirstProductsDto(String aisleId, List<SearchHitDto> items) {}

    /** Every aisle's first products, the aisles in the order of the category tree. */
    public record FirstProductsDto(List<AisleFirstProductsDto> aisles, PriceMetaDto meta) {}

    /** The aisle and type whose category page lists a product, under its main key. */
    public record ProductTaxonomyDto(String key, String aisleId, String typeId) {}
}
