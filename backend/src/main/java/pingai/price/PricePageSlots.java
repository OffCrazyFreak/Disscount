package pingai.price;

import java.time.Duration;
import java.util.function.Supplier;

import org.springframework.stereotype.Component;

/** How many price page calls of each kind run at once, shared by the controllers that answer them. */
@Component
public class PricePageSlots {

    // Long enough to ride out a short burst, short of the frontend's 2.5 s budget for optional lookups.
    static final Duration WAIT = Duration.ofSeconds(2);

    // A category page from the fourth on; a scraper walks deep pages, people mostly read the first ones.
    static final int FIRST_DEEP_PAGE = 3;

    // A shopping list asks for every item's prices at once and the web app gives each 10 s, so these wait longer.
    static final Duration PRODUCT_WAIT = Duration.ofSeconds(8);

    // All of them together stay under the connection pool's 22, so price reads never keep a signed-in call waiting for one.
    final CallSlots firstPages = new CallSlots(3, WAIT);
    final CallSlots deepPages = new CallSlots(1, WAIT);
    public final CallSlots searches = new CallSlots(2, WAIT);

    private final CallSlots localPrices = new CallSlots(1, WAIT);

    /** Wait for a turn to rank live offers before occupying one of the two shared search slots. */
    public <T> T search(boolean needsLocalPrices, Supplier<T> call) {
        return needsLocalPrices ? localPrices.run(() -> searches.run(call)) : searches.run(call);
    }

    // Taken before a search slot, so counting the filters never fills both.
    public final CallSlots searchFacets = new CallSlots(1, WAIT);

    // Light reads many pages need: chains, the category tree, a product's category and the search version.
    public final CallSlots plainReads = new CallSlots(3, WAIT);

    // Every store or its hours at once, thousands of rows, so they never hold up the light reads.
    public final CallSlots storeLists = new CallSlots(2, PRODUCT_WAIT);

    final CallSlots histories = new CallSlots(2, PRODUCT_WAIT);

    // Dozens of towns take seconds, so these never take a turn from a product page.
    public final CallSlots ranges = new CallSlots(2, PRODUCT_WAIT);

    final CallSlots products = new CallSlots(2, PRODUCT_WAIT);

    // Nearby prices and basket plans hold every matching store price in memory, so a few big ones at once could fill it.
    public final CallSlots nearby = new CallSlots(3, PRODUCT_WAIT);

    public CallSlots categoryPage(int page) {
        return page >= FIRST_DEEP_PAGE ? deepPages : firstPages;
    }
}
