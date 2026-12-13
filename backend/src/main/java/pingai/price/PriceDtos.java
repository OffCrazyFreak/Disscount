package pingai.price;

import java.time.Instant;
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

    /** The archive version the answer comes from, as `<data date>|<updated, UTC>`. */
    public record PriceMetaDto(String version) {}

    public record OfferStoreDto(String code, @Schema(nullable = true) String type, @Schema(nullable = true) String address,
                                @Schema(nullable = true) String city, @Schema(nullable = true) String zipcode) {}

    /**
     * One store's price for one product, under the key it was asked for; canonicalKey is the main key of the product the
     * key is linked to, the key itself when it has no link. priceDate is the newest day its chain's file arrived.
     */
    public record OfferDto(String productKey, String canonicalKey, String chain, OfferStoreDto store, LocalDate priceDate, MoneyDto regularPrice,
                           @Schema(nullable = true) MoneyDto specialPrice) {}

    public record OffersDto(List<OfferDto> items, PriceMetaDto meta) {}

    /** A store as the price files list it, with the pin the worker keeps for it; locationSource names where the pin came from. */
    public record DirectoryStoreDto(String chain, String code, @Schema(nullable = true) String type,
                                    @Schema(nullable = true) String address, @Schema(nullable = true) String city,
                                    @Schema(nullable = true) String zipcode, @Schema(nullable = true) String phone,
                                    @Schema(nullable = true) Double lat, @Schema(nullable = true) Double lon,
                                    @Schema(nullable = true, allowableValues = {"upstream", "chain_locator", "dgu", "geoapify", "nominatim", "manual"})
                                    String locationSource) {}

    public record StoreDirectoryDto(List<DirectoryStoreDto> stores, PriceMetaDto meta) {}

    /** Equal times never occur (a feed's closed day is an empty list); closes before opens runs past midnight. */
    public record TimeRangeDto(String opens, String closes) {}

    public record DatedRangesDto(LocalDate date, List<TimeRangeDto> ranges) {}

    /** One store's hours as the worker keeps them; the web app builds the shopper's week from these. */
    public record StoreHoursRowDto(String chain, String code,
                                   @Schema(description = "Monday first; a null day is one the source did not describe")
                                   List<List<TimeRangeDto>> weekly,
                                   List<DatedRangesDto> exceptions,
                                   @Schema(allowableValues = {"dated", "weekly"}) String sundays,
                                   @Schema(allowableValues = {"chain", "osm"}) String source,
                                   @Schema(nullable = true, description = "The store's own page, unless the link check found it gone")
                                   String checkUrl, Instant verifiedAt) {}

    /** A Sunday or holiday a chain announced days ahead; an empty code covers the whole chain. */
    public record HoursOverlayDto(String chain, String code, LocalDate date, List<TimeRangeDto> ranges,
                                  @Schema(allowableValues = {"chain", "osm"}) String source, Instant verifiedAt) {}

    /** `complete` once a weekly crawl has finished without error, so a partial first fill is never cached long. */
    public record StoreHoursRowsDto(List<StoreHoursRowDto> stores, List<HoursOverlayDto> overlays, boolean complete) {}

    /** One chain product's prices over the chain's stores: the lower of the regular and the special price per store. */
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
                                  List<ChainPriceDto> chains, PriceMetaDto meta) {}

    /**
     * A product found by a search, under its main key, with each chain's prices as on its product page, and the aisle
     * and type only where its category pages list it.
     */
    public record SearchHitDto(String key, String name, @Schema(nullable = true) String brand,
                               @Schema(nullable = true) String typeId, @Schema(nullable = true) String aisleId,
                               List<ChainPriceDto> chains) {}

    /** How many of all the search's matches have this type or aisle. */
    public record SearchFacetDto(String id, long count) {}

    /** One page of matches, best first, with the count and facets over every match. */
    public record SearchResultDto(List<SearchHitDto> items, long total, List<SearchFacetDto> aisles,
                                  List<SearchFacetDto> types, PriceMetaDto meta) {}

    /** A product type and how many products its category page lists: checked labels and sure guesses only. */
    public record CategoryTypeDto(String id, String slug, String nameHr, String nameEn, long products) {}

    /** An aisle, its products the sum of its types', with its types in shop order. */
    public record CategoryAisleDto(String id, String slug, String nameHr, String nameEn, long products,
                                   List<CategoryTypeDto> types) {}

    /** Every aisle in shop order; the slug is the Croatian name in lower case without diacritics, hyphenated. */
    public record CategoriesDto(List<CategoryAisleDto> aisles, PriceMetaDto meta) {}

    /** One page of an aisle's or type's products, sold in most chains first, with the count over all of them. */
    public record CategoryProductsDto(List<SearchHitDto> items, long total, PriceMetaDto meta) {}

    /** The aisle and type whose category page lists a product, under its main key. */
    public record ProductTaxonomyDto(String key, String aisleId, String typeId) {}
}
