package pingai.productimage.jobs;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import pingai.productimage.HiddenReason;
import pingai.productimage.ImageSource;
import pingai.productimage.ImageStatus;
import pingai.productimage.ProductImage;
import pingai.productimage.ProductImageRepository;
import pingai.productimage.ProductImageSetRepository;
import pingai.productimage.icecat.IcecatClient;
import pingai.productimage.icecat.IcecatIndexReader;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
@RequiredArgsConstructor
class IcecatSeedService {

    private static final Logger log = LoggerFactory.getLogger(IcecatSeedService.class);
    private static final int CHUNK = 500;
    // One row per barcode, so a photo an admin hid stays hidden when Icecat lists another data sheet first.
    private static final String KEY = "maker";

    private final IcecatClient icecat;
    private final ProductImageSetRepository sets;
    private final ProductImageRepository images;
    private final TransactionTemplate tx;

    public boolean enabled() {
        return icecat.enabled();
    }

    public int seed() throws IOException, InterruptedException {
        Set<String> wanted = new HashSet<>(sets.findAllEans());
        Map<String, String> photos;
        try (InputStream index = icecat.openIndex()) {
            photos = IcecatIndexReader.read(index, wanted);
        }

        List<Map.Entry<String, String>> entries = new ArrayList<>(photos.entrySet());
        for (int from = 0; from < entries.size(); from += CHUNK) {
            List<Map.Entry<String, String>> chunk = entries.subList(from, Math.min(entries.size(), from + CHUNK));
            tx.executeWithoutResult(status -> chunk.forEach(e -> apply(e.getKey(), e.getValue())));
        }

        log.info("Open Icecat seed: {} of {} catalogue EANs have a photo", photos.size(), wanted.size());
        return photos.size();
    }

    void apply(String ean, String url) {
        images.findByEanAndSourceAndExternalKey(ean, ImageSource.OPEN_ICECAT, KEY)
                .ifPresentOrElse(existing -> follow(existing, url), () -> images.save(ProductImage.builder()
                        .ean(ean)
                        .source(ImageSource.OPEN_ICECAT)
                        .status(ImageStatus.CANDIDATE)
                        .externalKey(KEY)
                        .sourceUrl(url)
                        .build()));
        SeedMains.repick(sets, images, ean);
    }

    /** A photo not copied yet follows a new address; a copied or rejected one stays as it is. */
    private void follow(ProductImage image, String url) {
        if (image.isRendered() || url.equals(image.getSourceUrl())) return;
        boolean skippedByJob = image.getStatus() == ImageStatus.HIDDEN
                && image.getHiddenReason() == HiddenReason.JOB_SKIPPED;
        if (image.getStatus() != ImageStatus.CANDIDATE && !skippedByJob) return;

        image.setSourceUrl(url);
        image.setStatus(ImageStatus.CANDIDATE);
        image.setHiddenReason(null);
        image.setRenderRetryAt(null);
        image.setRenderAttempts(null);
        images.save(image);
    }
}
