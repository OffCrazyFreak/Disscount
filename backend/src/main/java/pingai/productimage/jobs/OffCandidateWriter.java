package pingai.productimage.jobs;

import java.util.Optional;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import pingai.productimage.HiddenReason;
import pingai.productimage.ImageSource;
import pingai.productimage.ImageStatus;
import pingai.productimage.ProductImage;
import pingai.productimage.ProductImageRepository;
import pingai.productimage.openfoodfacts.OffDatabase;

@Component
@RequiredArgsConstructor
public class OffCandidateWriter {

    private final ProductImageRepository images;

    public void upsert(OffDatabase database, String ean, String externalKey, String rev, String lang) {
        Optional<ProductImage> existing = images.findByEanAndSourceAndExternalKey(ean, ImageSource.OPEN_FOOD_FACTS, externalKey);
        if (existing.isPresent()) {
            ProductImage image = existing.get();
            // A copied photo keeps the revision it was rendered from; one not copied yet follows Open Food Facts.
            boolean sameFile = database == image.getOffDatabase() && rev != null && rev.equals(image.getExternalRev());
            if (image.isRendered() || rev == null || sameFile) return;
            // A new revision is a different file, so one the job could not copy gets a new try; a rejection stays.
            images.followRevision(image.getId(), database, rev, ImageStatus.CANDIDATE, ImageStatus.HIDDEN,
                    HiddenReason.JOB_SKIPPED);
            return;
        }
        images.save(ProductImage.builder()
                .ean(ean)
                .source(ImageSource.OPEN_FOOD_FACTS)
                .status(ImageStatus.CANDIDATE)
                .offDatabase(database)
                .externalKey(externalKey)
                .externalRev(rev)
                .lang(lang)
                .build());
    }
}
