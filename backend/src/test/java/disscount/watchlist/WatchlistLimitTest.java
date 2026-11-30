package disscount.watchlist;

import disscount.shared.errors.LimitReachedException;
import disscount.shared.errors.UserLimit;
import disscount.support.Concurrently;
import disscount.support.FullStackTest;
import disscount.support.MigratedPostgres;
import disscount.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** PostgreSQL, because the concurrent adds are decided by its row locks, which H2 only imitates. */
@MigratedPostgres
class WatchlistLimitTest extends FullStackTest {

    private static final int LIMIT = UserLimit.WATCHLIST_ITEMS.max();

    @Autowired WatchlistItemService service;
    @Autowired WatchlistItemRepository watchlist;

    User owner;

    @BeforeEach
    void setUp() {
        owner = newUser("ana");
    }

    @Test
    void theFiftiethEntryPassesAndTheNextIsRefused() {
        saveEntries(LIMIT - 1);
        add("zadnji");

        assertThatThrownBy(() -> add("visak"))
                .isInstanceOfSatisfying(LimitReachedException.class,
                        e -> assertThat(e.getLimit()).isEqualTo(UserLimit.WATCHLIST_ITEMS));
        assertThat(watchlist.countActiveByUserId(owner.getId())).isEqualTo(LIMIT);
    }

    @Test
    void changingAThresholdAtTheCapStillPasses() {
        saveEntries(LIMIT);

        assertThat(add("proizvod-0").thresholdValue()).isEqualTo(5.0);
    }

    @Test
    void aCodePaddedWithZerosUpdatesTheSameWatch() {
        add("0012345678905");
        add("12345678905");

        assertThat(watchlist.findByUserId(owner.getId())).singleElement()
                .extracting(WatchlistItem::getProductApiId).isEqualTo("12345678905");
    }

    @Test
    void aRemovedEntryFreesItsPlace() {
        saveEntries(LIMIT);
        service.removeFromWatchlist(watchlist.findByUserId(owner.getId()).get(0).getId(), owner.getId());

        assertThat(add("novi").productApiId()).isEqualTo("novi");
    }

    @Test
    void concurrentAddsCannotPassTheCap() throws Exception {
        saveEntries(LIMIT - 1);

        List<Throwable> failures = Concurrently.run(6, i -> add("novi-" + i));

        assertThat(failures).hasSize(5).allMatch(LimitReachedException.class::isInstance);
        assertThat(watchlist.countActiveByUserId(owner.getId())).isEqualTo(LIMIT);
    }

    private WatchlistItemDto add(String productApiId) {
        return service.addOrUpdateWatchlist(owner.getId(), new WatchlistItemRequest(productApiId, WatchType.PERCENTAGE, 5.0));
    }

    private void saveEntries(int count) {
        watchlist.saveAll(IntStream.range(0, count).mapToObj(i -> WatchlistItem.builder()
                .userId(owner.getId())
                .productApiId("proizvod-" + i)
                .watchType(WatchType.PERCENTAGE)
                .thresholdValue(10.0)
                .build()).toList());
    }
}
