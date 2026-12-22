package pingai.price;

import java.time.Duration;

import org.springframework.stereotype.Component;

/** How many price page calls of each kind run at once, shared by the controllers that answer them. */
@Component
class PricePageSlots {

    // Long enough to ride out a short burst, short of the frontend's 2.5 s budget for optional lookups.
    static final Duration WAIT = Duration.ofSeconds(2);

    // A category page from the fourth on; a scraper walks deep pages, people mostly read the first ones.
    static final int FIRST_DEEP_PAGE = 3;

    // These 8 of the pool's 10 connections leave 2 for sign-in, lists and the background jobs.
    final CallSlots firstPages = new CallSlots(3, WAIT);
    final CallSlots deepPages = new CallSlots(1, WAIT);
    final CallSlots searches = new CallSlots(2, WAIT);
    final CallSlots products = new CallSlots(2, WAIT);

    CallSlots categoryPage(int page) {
        return page >= FIRST_DEEP_PAGE ? deepPages : firstPages;
    }
}
