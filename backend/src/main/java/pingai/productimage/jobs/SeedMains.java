package pingai.productimage.jobs;

import pingai.productimage.MainPicker;
import pingai.productimage.ProductImageRepository;
import pingai.productimage.ProductImageSetRepository;

final class SeedMains {

    private SeedMains() {}

    /** After an import added a candidate; a main photo an admin pinned stays. */
    static void repick(ProductImageSetRepository sets, ProductImageRepository images, String ean) {
        sets.findById(ean).filter(set -> !set.isPinned()).ifPresent(set ->
                MainPicker.pick(images.findByEanOrderByCreatedAtAsc(ean)).ifPresent(best -> {
                    set.setMainImageId(best.getId());
                    sets.save(set);
                }));
    }
}
