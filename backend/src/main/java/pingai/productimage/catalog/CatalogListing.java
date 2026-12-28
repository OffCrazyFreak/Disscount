package pingai.productimage.catalog;

import java.time.LocalDate;

/**
 * Which products count as on sale: priced in one of the last 14 daily archives, the newest one included, and still
 * offered by a store, as a page without a current price is kept out of search engines.
 */
public final class CatalogListing {

    // A daily archive holds 20 to 28 of the 29 chains, so one short day must not delist a chain's products.
    public static final int LISTED_FOR_ARCHIVE_DAYS = 14;

    /** Takes the date from {@link #listedSince}. */
    public static final String MAIN_KEYS = """
            select distinct coalesce(l.product_key, s.ean) as main_key
            from app.product_image_set s
            left join catalogue.current_link l on l.member_key = s.ean
            where s.has_price and s.last_seen_on >=
            """;

    private CatalogListing() {}

    /**
     * Counted back from the newest archive rather than today, so the list changes only when an import runs and an
     * upstream outage cannot empty it. Null when nothing was imported yet.
     */
    public static LocalDate listedSince(LocalDate newestArchive) {
        return newestArchive == null ? null : newestArchive.minusDays(LISTED_FOR_ARCHIVE_DAYS - 1);
    }
}
