package pingai.productimage.catalog;

import java.time.LocalDateTime;
import java.util.List;

/** What one price import changed in the listed set; the import's own time marks it as read. */
public record PriceRefreshResult(LocalDateTime pricesImportedAt, List<String> newlyListed, List<String> droppedOut) {}
