package pingai.shoppinglist.item;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import pingai.shared.CurrentUser;

import java.util.UUID;

@RestController
@RequestMapping("/api/shopping-lists/{listId}/items")
@RequiredArgsConstructor
@Tag(name = "Shopping List Items", description = "Shopping list item management endpoints")
class ShoppingListItemController {

    private final ShoppingListItemService shoppingListItemService;

    // On the optional-token chain, so callerId may be null; the service resolves access on each.

    @Operation(summary = "Add item to shopping list")
    @PostMapping
    public ResponseEntity<ShoppingListItemDto> addItemToShoppingList(
            @CurrentUser(required = false) UUID callerId,
            @PathVariable UUID listId,
            @Valid @RequestBody ShoppingListItemRequest request) {
        ShoppingListItemDto created = shoppingListItemService.addItemToShoppingList(listId, callerId, request);
        return ResponseEntity.ok(created);
    }

    @Operation(summary = "Create or update a shopping list item (idempotent, client supplied id); "
            + "only the owner creates, and a create keeps the amount as sent with no merge by name")
    @PutMapping("/{itemId}")
    public ResponseEntity<ShoppingListItemDto> saveShoppingListItem(
            @CurrentUser(required = false) UUID callerId,
            @PathVariable UUID listId,
            @PathVariable UUID itemId,
            @Valid @RequestBody ShoppingListItemRequest request) {
        return ResponseEntity.ok(shoppingListItemService.saveShoppingListItem(listId, itemId, callerId, request));
    }

    @Operation(summary = "Change only the fields sent on a shopping list item; an explicit null clears a nullable field")
    @PatchMapping("/{itemId}")
    public ResponseEntity<ShoppingListItemDto> patchShoppingListItem(
            @CurrentUser(required = false) UUID callerId,
            @PathVariable UUID listId,
            @PathVariable UUID itemId,
            @Valid @RequestBody ShoppingListItemPatchRequest patch) {
        return ResponseEntity.ok(shoppingListItemService.patchShoppingListItem(listId, itemId, callerId, patch));
    }

    @Operation(summary = "Delete shopping list item")
    @DeleteMapping("/{itemId}")
    public ResponseEntity<Void> deleteShoppingListItem(
            @CurrentUser(required = false) UUID callerId,
            @PathVariable UUID listId,
            @PathVariable UUID itemId) {
        shoppingListItemService.deleteShoppingListItem(listId, itemId, callerId);
        return ResponseEntity.noContent().build();
    }
}
