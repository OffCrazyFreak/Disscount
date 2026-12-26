package pingai.notification;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import io.swagger.v3.oas.annotations.media.Schema;

/** What the bell and the watchlist page show, read in one snapshot so they cannot disagree. */
record BellDto(List<PriceDropDto> priceDrops, List<ExpiringCardDto> expiringCards, List<WatchedPriceDto> watchedPrices) {

    /** A running offer; {@code productApiIds} are the barcodes the person watches it under, more than one once joined. */
    record PriceDropDto(
            UUID id,
            List<String> productApiIds,
            String name,
            @Schema(nullable = true) BigDecimal sizeAmount,
            @Schema(nullable = true) String sizeUnit,
            int usualCents,
            List<ShopPriceDto> shops,
            boolean isNew,
            @Schema(nullable = true) LocalDateTime newsAt) {
    }

    /** A saved card in its last week, its last day included. */
    record ExpiringCardDto(
            UUID id,
            UUID cardId,
            String cardName,
            String cardType,
            @Schema(nullable = true) String chainCode,
            String storeName,
            LocalDate expiresOn,
            boolean isNew,
            @Schema(nullable = true) LocalDateTime newsAt) {
    }

    /** The rule and every stated saving use the average; the lowest is the chain's cheapest store. */
    record ShopPriceDto(String chain, int avgCents, int lowestCents, boolean isSale) {
    }

    /** The best price among the person's shops, null when none sells it, and the usual one, null under 14 days of prices. */
    record WatchedPriceDto(
            String productApiId,
            @Schema(nullable = true) Integer bestAvgCents,
            @Schema(nullable = true) Integer bestLowestCents,
            @Schema(nullable = true) Integer usualCents) {
    }
}
