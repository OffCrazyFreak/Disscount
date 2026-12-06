package pingai.shoppinglist;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import pingai.shared.ProductUseCount;

@Repository
public interface ShoppingListRepository extends JpaRepository<ShoppingList, UUID> {

    /** Fetch-joined as ShoppingListMapper walks lazy items, so never paginate; id tiebreak fixes uuid order per database. */
    @Query("SELECT sl FROM ShoppingList sl LEFT JOIN FETCH sl.items "
            + "WHERE sl.ownerId = :ownerId "
            + "ORDER BY sl.updatedAt DESC, sl.createdAt DESC, sl.id DESC")
    List<ShoppingList> findActiveByOwnerId(UUID ownerId);

    @Query("SELECT COUNT(sl) FROM ShoppingList sl WHERE sl.ownerId = :ownerId")
    long countActiveByOwnerId(UUID ownerId);

    /** Per EAN the owners whose active lists hold it, so the catalogue can rank what people actually buy. */
    @Query("SELECT new pingai.shared.ProductUseCount(i.ean, COUNT(DISTINCT sl.ownerId)) "
            + "FROM ShoppingList sl JOIN sl.items i WHERE i.ean IS NOT NULL GROUP BY i.ean")
    List<ProductUseCount> countOwnersPerEan();

    @Query("SELECT new pingai.shoppinglist.ListSharing(sl.ownerId, sl.linkAccess) FROM ShoppingList sl WHERE sl.id = :id")
    Optional<ListSharing> findSharingById(UUID id);

    // Native from here on: @SQLRestriction hides deleted lists from JPQL.

    /** Deleted lists keep their id, so a replayed create answers 404 instead of reviving one. */
    @Query(value = "SELECT COUNT(*) > 0 FROM app.shopping_list WHERE id = :id", nativeQuery = true)
    boolean existsIncludingDeletedById(UUID id);

    /** A repeat delete of the caller's own list finds it here and answers 204. */
    @Query(value = "SELECT COUNT(*) > 0 FROM app.shopping_list WHERE id = :id AND owner_id = :ownerId "
            + "AND deleted_at IS NOT NULL", nativeQuery = true)
    boolean isDeletedByOwner(UUID id, UUID ownerId);

    /** Native, so lists the owner deleted lose their link too; @SQLRestriction hides them from JPQL. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE app.shopping_list SET link_access = NULL WHERE owner_id = :ownerId AND link_access IS NOT NULL",
            nativeQuery = true)
    int unshareAllOfOwner(UUID ownerId);
}
