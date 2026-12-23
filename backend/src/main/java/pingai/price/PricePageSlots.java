package pingai.price;

import java.time.Duration;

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

    // At most 8 of the pool's 10 connections go to these calls; the other public reads are not capped.
    final CallSlots firstPages = new CallSlots(3, WAIT);
    final CallSlots deepPages = new CallSlots(1, WAIT);
    public final CallSlots searches = new CallSlots(2, WAIT);

    // Taken before a search slot, so counting the filters never fills both.
    public final CallSlots searchFacets = new CallSlots(1, WAIT);

    final CallSlots products = new CallSlots(2, PRODUCT_WAIT);

    public CallSlots categoryPage(int page) {
        return page >= FIRST_DEEP_PAGE ? deepPages : firstPages;
    }
}
