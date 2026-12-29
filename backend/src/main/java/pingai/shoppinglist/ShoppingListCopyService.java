package pingai.shoppinglist;

import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import pingai.shared.errors.ForbiddenException;
import pingai.shoppinglist.item.ShoppingListItem;

import java.util.List;
import java.util.UUID;

/** Its own service: it reads someone else's list in one transaction, so a failure leaves no half-filled copy. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
class ShoppingListCopyService {

    private final ShoppingListRepository shoppingListRepository;
    private final ShoppingListAccessService accessService;
    private final ShoppingListService shoppingListService;
    private final ShoppingListGuard guard;
    private final ShoppingListMapper shoppingListMapper;
    private final ShoppingListQuota quota;

    @PreAuthorize("@shoppingListGuard.canWrite(#listId, #userId)")
    @Transactional
    public ShoppingListDto copy(UUID listId, UUID userId, ShoppingListCopyRequest request) {
        ShoppingList source = shoppingListService.findVisible(listId, userId);
        guard.requireWriteUser(userId);

        // Only an owner may carry sharing across, or a recipient could hand out a link the owner never chose.
        if (request.isIncludeSharing() && !accessService.resolve(source, userId).isOwner()) {
            throw new ForbiddenException("error.shoppingList.ownerOnlyCopySharing");
        }

        List<ShoppingListItem> sourceItems = request.isIncludeItems()
                ? source.getItems().stream().filter(item -> item.getDeletedAt() == null).toList()
                : List.of();
        quota.requireRoomForList(userId, sourceItems.size());

        ShoppingList copy = ShoppingList.builder()
                .ownerId(userId)
                .title(request.getTitle())
                .aisleOrder(source.getAisleOrder())
                .linkAccess(request.isIncludeSharing() ? source.getLinkAccess() : null)
                .build();

        sourceItems.stream()
                .map(item -> copyItem(item, copy, userId, request.isIncludeProgress()))
                .forEach(copy.getItems()::add);

        // Cascades to the items, so the list and everything on it commit as one.
        return shoppingListMapper.toDto(shoppingListRepository.save(copy), ListAccess.OWNER);
    }

    private ShoppingListItem copyItem(
            ShoppingListItem source, ShoppingList target, UUID actorId, boolean includeProgress) {
        // A plain item's store and price were typed for it, so they are part of the item, not shopping progress.
        boolean keepsChoices = includeProgress || source.getEan() == null;

        return ShoppingListItem.builder()
                .shoppingList(target)
                .ean(source.getEan())
                .brand(source.getBrand())
                .name(source.getName())
                .quantity(source.getQuantity())
                .unit(source.getUnit())
                .amount(source.getAmount())
                // A catalogue item's four move together, because a tick without its price is a claim with no evidence.
                .isChecked(includeProgress ? source.getIsChecked() : false)
                .chainCode(keepsChoices ? source.getChainCode() : null)
                .avgPrice(includeProgress ? source.getAvgPrice() : null)
                .storePrice(keepsChoices ? source.getStorePrice() : null)
                .updatedByUserId(actorId)
                .build();
    }
}
