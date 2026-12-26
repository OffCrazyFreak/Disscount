package pingai.shoppinglist.item;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import pingai.shoppinglist.ShoppingList;

@Repository
public interface ShoppingListItemRepository extends JpaRepository<ShoppingListItem, UUID> {

    @Query("SELECT sli FROM ShoppingListItem sli WHERE sli.shoppingList = :shoppingList ORDER BY sli.createdAt ASC")
    List<ShoppingListItem> findActiveByShoppingList(ShoppingList shoppingList);

    @Query("SELECT COUNT(sli) FROM ShoppingListItem sli WHERE sli.shoppingList = :shoppingList")
    long countActiveByShoppingList(ShoppingList shoppingList);

    @Query("SELECT sli FROM ShoppingListItem sli WHERE sli.id = :id AND sli.shoppingList = :shoppingList")
    Optional<ShoppingListItem> findActiveByIdAndShoppingList(UUID id, ShoppingList shoppingList);

    // Native from here on: @SQLRestriction hides deleted items from JPQL.

    /** Any list, deleted rows included, so a create by PUT never revives or moves an item. */
    @Query(value = "SELECT COUNT(*) > 0 FROM app.shopping_list_item WHERE id = :id", nativeQuery = true)
    boolean existsIncludingDeletedById(UUID id);

    /** A repeat delete of an item already gone from this list answers 204. */
    @Query(value = "SELECT COUNT(*) > 0 FROM app.shopping_list_item WHERE id = :id AND shopping_list_id = :listId "
            + "AND deleted_at IS NOT NULL", nativeQuery = true)
    boolean isDeletedFromList(UUID id, UUID listId);
}
