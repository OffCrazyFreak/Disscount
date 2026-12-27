package pingai.productimage.jobs;

import pingai.productimage.MainPicker;
import pingai.productimage.ProductImageRepository;
import pingai.productimage.ProductImageSetRepository;

final class SeedMains {

    private SeedMains() {}

    /** After an import added a candidate; a main photo an admin pinned stays. */
    static void repick(ProductImageSetRepository sets, ProductImageRepository images, String ean) {
        sets.findById(ean).filter(set -> !set.isPinned()).ifPresent(set ->
                MainPicker.pick(images.findByEanOrderByCreatedAtAsc(ean))
                        // Unchanged rows stay unlocked, so an import does not hold up admins.
                        .filter(best -> !best.getId().equals(set.getMainImageId()))
                        .ifPresent(best -> sets.pointUnpinnedMain(ean, best.getId())));
    }
}
