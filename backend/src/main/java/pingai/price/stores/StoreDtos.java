package pingai.price.stores;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import pingai.price.PriceDtos.PriceMetaDto;
import io.swagger.v3.oas.annotations.media.Schema;

/** The store directory and opening hours the worker keeps next to the prices. */
public final class StoreDtos {

    private StoreDtos() {}

    /** A store as the price files list it, with the pin the worker keeps for it; locationSource names where the pin came from. */
    public record DirectoryStoreDto(String chain, String code, @Schema(nullable = true) String type,
                                    @Schema(nullable = true) String address, @Schema(nullable = true) String city,
                                    @Schema(nullable = true) String zipcode, @Schema(nullable = true) String phone,
                                    @Schema(nullable = true) Double lat, @Schema(nullable = true) Double lon,
                                    @Schema(nullable = true, allowableValues = {"upstream", "chain_locator", "dgu", "geoapify", "nominatim", "manual"})
                                    String locationSource) {}

    /** dguDate is the DGU address register's own date when the worker last read it, which its licence asks the credit to show. */
    public record StoreDirectoryDto(List<DirectoryStoreDto> stores, PriceMetaDto meta,
                                    @Schema(nullable = true) LocalDate dguDate) {}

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

    /** What the worker writes and /v1/store-hours/compact sends as it is; here only so the API description names its fields. */
    record CompactStoreHoursDto(List<Object> weeklyTemplates, LocalDate baseDate, List<Object> datedLists,
                                List<Instant> verifiedTimes, List<String> checkUrls, Map<String, Object> stores,
                                List<LocalDate> holidays, Instant generatedAt, boolean complete) {}
}
