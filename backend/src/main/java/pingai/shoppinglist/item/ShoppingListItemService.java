package pingai.shoppinglist.item;

import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import pingai.shared.errors.ForbiddenException;
import pingai.shared.errors.NotFoundException;
import pingai.shared.CanonicalBarcode;
import pingai.shared.Timestamps;
import pingai.shoppinglist.ListAccess;
import pingai.shoppinglist.ShoppingList;
import pingai.shoppinglist.ShoppingListAccessService;
import pingai.shoppinglist.ShoppingListGuard;
import pingai.shoppinglist.ShoppingListMapper;
import pingai.shoppinglist.ShoppingListQuota;
import pingai.shoppinglist.ShoppingListRepository;
import pingai.shoppinglist.ShoppingListService;

import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;

/** Each method resolves access; findVisible answers not-found, so item endpoints cannot probe for list ids. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class ShoppingListItemService {

    private static final String NOT_FOUND = "error.shoppingListItem.notFound";

    private final ShoppingListItemRepository shoppingListItemRepository;
    private final ShoppingListRepository shoppingListRepository;
    private final ShoppingListAccessService accessService;
    private final ShoppingListService shoppingListService;
    private final ShoppingListGuard guard;
    private final ShoppingListMapper shoppingListMapper;
    private final ShoppingListQuota quota;

    /** Owner only: an unbounded right to add to someone's list waits for per-person revocation in version 2. */
    @PreAuthorize("@shoppingListGuard.canWrite(#shoppingListId, #userId)")
    @Transactional
    public ShoppingListItemDto addItemToShoppingList(UUID shoppingListId, UUID userId, ShoppingListItemRequest request) {
        ShoppingList shoppingList = shoppingListService.findVisible(shoppingListId, userId);
        guard.requireWriteUser(userId);

        if (!accessService.resolve(shoppingList, userId).isOwner()) {
            throw new ForbiddenException("error.shoppingList.ownerOnlyAddItems");
        }

        quota.lockOwner(shoppingList);

        String ean = CanonicalBarcode.of(ShoppingListItemMatcher.blankToNull(request.ean()));
        String name = request.name().strip();
        Optional<ShoppingListItem> existingItem = ShoppingListItemMatcher.findMergeTarget(
                shoppingListItemRepository.findActiveByShoppingList(shoppingList), ean, name);

        ShoppingListItem item;
        if (existingItem.isPresent()) {
            item = existingItem.get();
            int newAmount = Math.min(item.getAmount() + request.amountOrOne(), ShoppingListItemRequest.MAX_AMOUNT);
            item.setAmount(newAmount);

            if (ean != null) {
                item.setEan(ean);
                item.setName(name);
            }
            if (request.brand() != null) item.setBrand(request.brand());
            if (request.quantity() != null) item.setQuantity(request.quantity());
            if (request.unit() != null) item.setUnit(request.unit());
            if (request.chainCode() != null) item.setChainCode(request.chainCode());
            if (request.avgPrice() != null) item.setAvgPrice(request.avgPrice());
            if (request.storePrice() != null) item.setStorePrice(request.storePrice());

            item.setUpdatedAt(Timestamps.nowUtc());
            item.setUpdatedByUserId(userId);
        } else {
            // A merge adds no row, so only a new item counts against the cap.
            quota.requireRoomForItem(shoppingList);
            item = newItem(UUID.randomUUID(), shoppingList, userId, request);
        }

        item = shoppingListItemRepository.save(item);
        touchList(shoppingList);

        return shoppingListMapper.toItemDto(item, ListAccess.OWNER);
    }

    /**
     * SHOP is enough to update: ticking off and choosing a store is the in-the-shop level. An unknown id is created
     * by the owner only, with the amount as sent and no merge by name, so a replay lands once (owner, 2026-10-13).
     */
    @PreAuthorize("@shoppingListGuard.canCheckItems(#listId, #userId)")
    @Transactional
    public ShoppingListItemDto saveShoppingListItem(
            UUID listId, UUID itemId, UUID userId, ShoppingListItemRequest request) {
        ShoppingList list = shoppingListService.findVisible(listId, userId);
        guard.requireWriteUser(userId);
        ListAccess access = requireAccess(list, userId, ListAccess::canCheck);

        Optional<ShoppingListItem> existing = shoppingListItemRepository.findActiveByIdAndShoppingList(itemId, list);
        if (existing.isPresent()) {
            return update(list, existing.get(), userId, access, item -> applyItemUpdate(item, request, access));
        }

        // Deleted or on another list: a replay must neither revive nor move it.
        if (shoppingListItemRepository.existsIncludingDeletedById(itemId)) {
            throw new NotFoundException(NOT_FOUND);
        }
        if (!access.isOwner()) {
            throw new ForbiddenException("error.shoppingList.ownerOnlyAddItems");
        }

        // Before the second look, so a replay racing this one waits and then updates the row it made.
        quota.lockOwner(list);
        existing = shoppingListItemRepository.findActiveByIdAndShoppingList(itemId, list);
        if (existing.isPresent()) {
            return update(list, existing.get(), userId, access, item -> applyItemUpdate(item, request, access));
        }
        if (shoppingListItemRepository.existsIncludingDeletedById(itemId)) {
            throw new NotFoundException(NOT_FOUND);
        }

        quota.requireRoomForItem(list);
        ShoppingListItem item = shoppingListItemRepository.save(newItem(itemId, list, userId, request));
        touchList(list);

        return shoppingListMapper.toItemDto(item, access);
    }

    /** Only the fields sent change, so a tick from one device cannot undo another device's rename. */
    @PreAuthorize("@shoppingListGuard.canCheckItems(#listId, #userId)")
    @Transactional
    public ShoppingListItemDto patchShoppingListItem(
            UUID listId, UUID itemId, UUID userId, ShoppingListItemPatchRequest patch) {
        ShoppingList list = shoppingListService.findVisible(listId, userId);
        guard.requireWriteUser(userId);
        ListAccess access = requireAccess(list, userId, ListAccess::canCheck);

        return update(list, findItem(list, itemId), userId, access,
                item -> ShoppingListItemPatcher.apply(item, patch, access.canEditItems()));
    }

    @PreAuthorize("@shoppingListGuard.canEditItems(#listId, #userId)")
    @Transactional
    public void deleteShoppingListItem(UUID listId, UUID itemId, UUID userId) {
        ShoppingList list = shoppingListService.findVisible(listId, userId);
        guard.requireWriteUser(userId);
        requireAccess(list, userId, ListAccess::canEditItems);

        Optional<ShoppingListItem> live = shoppingListItemRepository.findActiveByIdAndShoppingList(itemId, list);
        if (live.isEmpty()) {
            if (shoppingListItemRepository.isDeletedFromList(itemId, listId)) {
                return;
            }
            throw new NotFoundException(NOT_FOUND);
        }

        ShoppingListItem item = live.get();
        item.setDeletedAt(Timestamps.nowUtc());
        shoppingListItemRepository.save(item);
        touchList(list);
    }

    private ShoppingListItemDto update(
            ShoppingList list, ShoppingListItem item, UUID userId, ListAccess access, Consumer<ShoppingListItem> change) {
        change.accept(item);
        item.setUpdatedAt(Timestamps.nowUtc());
        item.setUpdatedByUserId(userId);

        item = shoppingListItemRepository.save(item);
        touchList(list);

        return shoppingListMapper.toItemDto(item, access);
    }

    private static ShoppingListItem newItem(UUID id, ShoppingList list, UUID userId, ShoppingListItemRequest request) {
        return ShoppingListItem.builder()
                .id(id)
                .shoppingList(list)
                .ean(CanonicalBarcode.of(ShoppingListItemMatcher.blankToNull(request.ean())))
                .brand(request.brand())
                .name(request.name().strip())
                .quantity(request.quantity())
                .unit(request.unit())
                .amount(request.amountOrOne())
                .isChecked(request.checkedOrFalse())
                .chainCode(request.chainCode())
                .avgPrice(request.avgPrice())
                .storePrice(request.storePrice())
                .updatedByUserId(userId)
                .build();
    }

    private ShoppingListItem findItem(ShoppingList list, UUID itemId) {
        return shoppingListItemRepository.findActiveByIdAndShoppingList(itemId, list)
                .orElseThrow(() -> new NotFoundException(NOT_FOUND));
    }

    private ListAccess requireAccess(
            ShoppingList list, UUID userId, java.util.function.Predicate<ListAccess> allowed) {
        ListAccess access = accessService.resolve(list, userId);
        if (!allowed.test(access)) {
            throw new ForbiddenException("error.shoppingList.insufficientAccess");
        }
        return access;
    }

    /** Structural fields stay as stored, so a SHOP caller cannot rename or resize with a fuller payload. */
    private void applyItemUpdate(ShoppingListItem item, ShoppingListItemRequest request, ListAccess access) {
        item.setIsChecked(request.checkedOrFalse());
        item.setChainCode(request.chainCode());
        item.setAvgPrice(request.avgPrice());
        item.setStorePrice(request.storePrice());

        if (!access.canEditItems()) {
            return;
        }

        // A plain item has no EAN to send back, and a missing one must never unlink a product.
        String ean = CanonicalBarcode.of(ShoppingListItemMatcher.blankToNull(request.ean()));
        if (ean != null) item.setEan(ean);
        item.setBrand(request.brand());
        item.setName(request.name().strip());
        item.setQuantity(request.quantity());
        item.setUnit(request.unit());
        item.setAmount(request.amountOrOne());
    }

    /** Item activity reorders the owner's list index, which sorts by updatedAt. */
    private void touchList(ShoppingList list) {
        list.setUpdatedAt(Timestamps.nowUtc());
        shoppingListRepository.save(list);
    }
}
