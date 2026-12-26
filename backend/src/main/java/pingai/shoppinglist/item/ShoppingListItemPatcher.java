package pingai.shoppinglist.item;

import java.util.Optional;
import java.util.function.Consumer;

import pingai.shared.CanonicalBarcode;

/** Applies a field-level change; last write wins per field, in the order the server receives them. */
final class ShoppingListItemPatcher {

    private ShoppingListItemPatcher() {
    }

    /** Structural fields need EDIT and are skipped for SHOP, as the full update does, rather than refused. */
    static void apply(ShoppingListItem item, ShoppingListItemPatchRequest patch, boolean canEditItems) {
        if (patch.getIsChecked() != null) item.setIsChecked(patch.getIsChecked());
        setIfSent(patch.getChainCode(), item::setChainCode);
        setIfSent(patch.getAvgPrice(), item::setAvgPrice);
        setIfSent(patch.getStorePrice(), item::setStorePrice);

        if (!canEditItems) {
            return;
        }

        String ean = CanonicalBarcode.of(ShoppingListItemMatcher.blankToNull(patch.getEan()));
        if (ean != null) item.setEan(ean);
        if (patch.getName() != null) item.setName(patch.getName().strip());
        if (patch.getAmount() != null) item.setAmount(patch.getAmount());
        setIfSent(patch.getBrand(), item::setBrand);
        setIfSent(patch.getQuantity(), item::setQuantity);
        setIfSent(patch.getUnit(), item::setUnit);
    }

    /** Null when the key was left out; an explicit null arrives as an empty Optional, which clears. */
    @SuppressWarnings("OptionalAssignedToNull")
    private static <T> void setIfSent(Optional<T> sent, Consumer<T> setter) {
        if (sent != null) {
            setter.accept(sent.orElse(null));
        }
    }
}
