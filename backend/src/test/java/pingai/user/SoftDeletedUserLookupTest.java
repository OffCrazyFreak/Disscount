package pingai.user;

import pingai.preferences.pinnedplace.BulkPinnedPlaceRequest;
import pingai.preferences.pinnedstore.BulkPinnedStoreRequest;
import pingai.preferences.pinnedplace.PinnedPlaceService;
import pingai.preferences.pinnedstore.PinnedStoreService;
import pingai.shared.Timestamps;
import pingai.shoppinglist.ShoppingListAccessService;
import pingai.shoppinglist.ShoppingListGuard;
import pingai.shoppinglist.ShoppingListMapper;
import pingai.shoppinglist.ShoppingListQuota;
import pingai.shoppinglist.ShoppingListRequest;
import pingai.shoppinglist.ShoppingListService;
import pingai.watchlist.WatchlistItemRequest;
import pingai.watchlist.WatchlistItemService;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.context.annotation.Import;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** A token minted before the deletion is still valid for its lifetime, so each lookup must refuse the row itself. */
@DataJpaTest(showSql = false)
@Import({ActiveUsers.class, AuthIdentityDao.class, WatchlistItemService.class, PinnedPlaceService.class, PinnedStoreService.class,
        ShoppingListService.class, ShoppingListAccessService.class, ShoppingListGuard.class,
        ShoppingListMapper.class, ShoppingListQuota.class})
class SoftDeletedUserLookupTest {

    @Autowired UserRepository users;
    @Autowired TestEntityManager entityManager;
    @Autowired WatchlistItemService watchlist;
    @Autowired PinnedPlaceService pinnedPlaces;
    @Autowired PinnedStoreService pinnedStores;
    @Autowired ShoppingListService shoppingLists;
    @Autowired ShoppingListGuard shoppingListGuard;

    private UUID deletedUserId;

    @BeforeEach
    void setUp() {
        deletedUserId = users.saveAndFlush(User.builder().id(UUID.randomUUID()).deletedAt(Timestamps.nowUtc()).build()).getId();
        // A later request starts a new persistence context; the saved instance would otherwise answer lookups by id.
        entityManager.clear();
    }

    private static void assertRefusedAsUnknownUser(ThrowingCallable call) {
        assertThatThrownBy(call).hasMessage("error.user.notFound");
    }

    @Test
    void aSoftDeletedUserCannotWriteAWatchlistItem() {
        assertRefusedAsUnknownUser(() -> watchlist.addOrUpdateWatchlist(deletedUserId, new WatchlistItemRequest(null, null, null)));
    }

    @Test
    void aSoftDeletedUserCannotReplacePinnedPlaces() {
        assertRefusedAsUnknownUser(() -> pinnedPlaces.updatePinnedPlaces(deletedUserId, new BulkPinnedPlaceRequest(List.of())));
    }

    @Test
    void aSoftDeletedUserCannotReplacePinnedStores() {
        assertRefusedAsUnknownUser(() -> pinnedStores.updatePinnedStores(deletedUserId, new BulkPinnedStoreRequest(List.of())));
    }

    @Test
    void aSoftDeletedUserCannotCreateOrReadShoppingLists() {
        assertRefusedAsUnknownUser(() -> shoppingLists.createShoppingList(deletedUserId, new ShoppingListRequest("Popis", null, null)));
        assertRefusedAsUnknownUser(() -> shoppingLists.getUserShoppingLists(deletedUserId));
        assertRefusedAsUnknownUser(() -> shoppingListGuard.requireWriteUser(deletedUserId));
    }
}
