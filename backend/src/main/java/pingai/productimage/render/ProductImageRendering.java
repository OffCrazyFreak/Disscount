package pingai.productimage.render;

import java.io.IOException;
import java.io.InputStream;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Predicate;

import pingai.productimage.ImageSource;
import pingai.productimage.ImageStatus;
import pingai.productimage.ProductImage;
import pingai.productimage.ProductImageRepository;
import pingai.productimage.catalog.Barcodes;
import pingai.productimage.openfoodfacts.OffImageUrls;
import pingai.productimage.openfoodfacts.OpenFoodFactsClient;
import pingai.productimage.render.ProductImageRenderer.Crop;
import pingai.productimage.render.ProductImageRenderer.Rendered;
import pingai.shared.AfterRollback;
import pingai.shared.errors.BadRequestException;
import pingai.shared.errors.NotFoundException;
import pingai.shared.photo.PhotoStore;
import pingai.shared.photo.PhotoStoreConfig;
import pingai.shared.errors.ServiceUnavailableException;
import pingai.shared.photo.PhotoDecodeLimiter;
import pingai.shared.photo.StoredPhoto;
import pingai.shared.Timestamps;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/** Renders a photo from its untouched source, so a new crop never compounds an earlier one. */
@Component
@RequiredArgsConstructor
public class ProductImageRendering {

    private static final Logger log = LoggerFactory.getLogger(ProductImageRendering.class);
    private static final String WEBP = "image/webp";

    @Qualifier(PhotoStoreConfig.PRODUCT_PHOTOS)
    private final PhotoStore store;
    @Qualifier(PhotoStoreConfig.PRODUCT_ORIGINALS)
    private final PhotoStore originals;
    private final OpenFoodFactsClient off;
    private final ProductImageRepository images;
    private final PhotoDecodeLimiter decodes;
    private final TransactionTemplate tx;
    private final ProductImageCleanupService cleanup;

    public void render(ProductImage image) {
        apply(image, upload(image));
    }

    /**
     * A new upload, rendered from its bytes before its row exists and outside any transaction, so no connection waits
     * on the decode. The caller attaches the files to the row it writes, or discards them when that write fails.
     */
    public RenderedFiles renderUpload(String ean, byte[] original) {
        Rendered rendered = decodes.run(() -> render(original, 0, null, ean, null));
        logOverCeiling(ean, null, rendered);

        // Keys of its own, so deleting them after a failed write can never take files another upload's row points at.
        RenderedFiles files = filesAt(contentBase(ean, rendered) + "-" + UUID.randomUUID().toString().substring(0, 8),
                rendered);
        try {
            store.put(files.fullKey(), rendered.full(), WEBP);
            store.put(files.smallKey(), rendered.small(), WEBP);
        } catch (RuntimeException | Error e) {
            discardUpload(files);
            throw e;
        }
        return files;
    }

    public void attach(ProductImage image, RenderedFiles files) {
        apply(image, files);
    }

    /** Each key on its own, so a failure on one still removes the other. */
    public void discardUpload(RenderedFiles files) {
        for (String key : new String[]{files.fullKey(), files.smallKey()}) {
            try {
                if (!images.anyRowPointsAt(key)) delete(key);
            } catch (RuntimeException e) {
                log.warn("Could not remove the file {} of a failed product photo upload: {}", key, e.getMessage());
            }
        }
    }

    /** Downloads take seconds, so it writes onto the current row and drops its copy if the photo changed meanwhile. */
    public void renderCandidate(ProductImage loaded) {
        RenderedFiles copy = upload(loaded);
        writeIf(loaded, copy, i -> stillWaiting(i, loaded) && sameFraming(i, loaded));
    }

    /** Renders a shown photo again from its source, dropping the result if an admin reframed or replaced it. */
    public void rerender(ProductImage loaded) {
        RenderedFiles copy = upload(loaded);
        writeIf(loaded, copy, i -> Objects.equals(i.getFullKey(), loaded.getFullKey()) && sameFraming(i, loaded));
    }

    /** Checks and writes under one row lock, taken only after the slow download. */
    private void writeIf(ProductImage loaded, RenderedFiles copy, Predicate<ProductImage> unchanged) {
        tx.executeWithoutResult(status -> images.lockById(loaded.getId()).filter(unchanged).ifPresentOrElse(current -> {
            current.setRenderAttempts(null);
            current.setRenderRetryAt(null);
            apply(current, copy);
        }, () -> {
            deleteIfUnused(copy.fullKey(), null);
            deleteIfUnused(copy.smallKey(), null);
        }));
    }

    /** True while the row is still the uncopied candidate the job loaded, so the job may write to it. */
    public static boolean stillWaiting(ProductImage current, ProductImage loaded) {
        return current.getStatus() == ImageStatus.CANDIDATE && !current.isRendered()
                && current.getOffDatabase() == loaded.getOffDatabase()
                && Objects.equals(current.getExternalRev(), loaded.getExternalRev())
                && Objects.equals(current.getSourceUrl(), loaded.getSourceUrl());
    }

    private static boolean sameFraming(ProductImage current, ProductImage loaded) {
        return current.getRotation() == loaded.getRotation()
                && Objects.equals(current.getCropX(), loaded.getCropX())
                && Objects.equals(current.getCropY(), loaded.getCropY())
                && Objects.equals(current.getCropWidth(), loaded.getCropWidth())
                && Objects.equals(current.getCropHeight(), loaded.getCropHeight());
    }

    private RenderedFiles upload(ProductImage image) {
        Crop crop = image.hasCrop()
                ? new Crop(image.getCropX(), image.getCropY(), image.getCropWidth(), image.getCropHeight())
                : null;
        byte[] source = source(image);
        Rendered rendered = decodes.run(() -> render(source, image.getRotation(), crop, image.getEan(), image.getId()));
        logOverCeiling(image.getEan(), image.getId(), rendered);

        RenderedFiles copy = filesAt(contentBase(image.getEan(), rendered), rendered);
        // The keys follow the content, so the same photo uploaded earlier may already own these files.
        AfterRollback.run(() -> {
            if (!images.anyRowPointsAt(copy.fullKey())) delete(copy.fullKey());
            if (!images.anyRowPointsAt(copy.smallKey())) delete(copy.smallKey());
        });
        store.put(copy.fullKey(), rendered.full(), WEBP);
        store.put(copy.smallKey(), rendered.small(), WEBP);
        return copy;
    }

    private static String contentBase(String ean, Rendered rendered) {
        return PhotoStoreConfig.PRODUCTS_FOLDER + "/" + Barcodes.storageFolder(ean) + "/" + rendered.sha256().substring(0, 20);
    }

    private static RenderedFiles filesAt(String base, Rendered rendered) {
        return new RenderedFiles(base + ".webp", base + "-small.webp", rendered.fullWidth(), rendered.fullHeight(),
                rendered.sourceWidth(), rendered.sourceHeight());
    }

    private static void logOverCeiling(String ean, UUID imageId, Rendered rendered) {
        if (rendered.overCeiling()) {
            log.info("Product photo {} for {} stays over its size ceiling at the lowest quality: full {}, small {} bytes",
                    imageId, ean, rendered.full().length, rendered.small().length);
        }
    }

    private void apply(ProductImage image, RenderedFiles copy) {
        String oldFull = image.getFullKey();
        String oldThumb = image.getThumbKey();
        String oldSmall = image.getSmallKey();
        image.setFullKey(copy.fullKey());
        image.setThumbKey(null);
        image.setSmallKey(copy.smallKey());
        image.setFullWidth(copy.fullWidth());
        image.setFullHeight(copy.fullHeight());
        image.setRenderedAt(Timestamps.nowUtc());
        image.setOriginalWidth(copy.width());
        image.setOriginalHeight(copy.height());
        if (image.getStatus() == ImageStatus.CANDIDATE) {
            image.setStatus(ImageStatus.VERIFIED);
        }
        images.save(image);

        deleteIfUnused(oldFull, copy.fullKey());
        deleteIfUnused(oldThumb, null);
        deleteIfUnused(oldSmall, copy.smallKey());
    }

    /** The renderer only reads the bytes it is given, so an unexpected failure is this photo's, not an outage. */
    private static Rendered render(byte[] source, int rotation, Crop crop, String ean, UUID imageId) {
        try {
            return ProductImageRenderer.render(source, rotation, crop);
        } catch (BadRequestException e) {
            throw e;
        } catch (RuntimeException e) {
            log.warn("Product photo {} for {} could not be rendered", imageId, ean, e);
            throw new PhotoRenderFailedException(e);
        }
    }

    public String originalUrl(ProductImage image) {
        if (image.getSource() == ImageSource.OPEN_FOOD_FACTS) {
            return OffImageUrls.full(image.getOffDatabase(), image.getEan(), image.getExternalKey(), image.getExternalRev());
        }
        return image.getSourceUrl();
    }

    private byte[] source(ProductImage image) {
        if (image.getSource() == ImageSource.OPEN_FOOD_FACTS || image.getSource() == ImageSource.OPEN_ICECAT) {
            return off.download(originalUrl(image));
        }
        // A kept photo of an erased user has no original left to crop from.
        if (image.getOriginalKey() == null) throw new NotFoundException("error.productImage.notFound");
        // The row exists but its folder is switched off, which is an outage rather than a missing photo.
        if (!originals.enabled()) throw new ServiceUnavailableException("error.productImage.unavailable");
        StoredPhoto stored = originals.get(image.getOriginalKey())
                .orElseThrow(() -> new NotFoundException("error.productImage.notFound"));
        try (stored; InputStream in = stored.stream()) {
            return in.readAllBytes();
        } catch (IOException e) {
            throw new IllegalStateException("Could not read the original photo", e);
        }
    }

    /** Deletes a deleted photo's public files once no other row points at them; call after clearing the row's keys. */
    public void dropFiles(String fullKey, String thumbKey, String smallKey) {
        deleteIfUnused(fullKey, null);
        deleteIfUnused(thumbKey, null);
        deleteIfUnused(smallKey, null);
    }

    private void deleteIfUnused(String oldKey, String newKey) {
        if (oldKey == null || oldKey.equals(newKey)) return;
        if (images.existsByFullKey(oldKey) || images.existsByThumbKey(oldKey) || images.existsBySmallKey(oldKey)) return;
        // A rolled back transaction still points at the old file, so it may only go once the new keys are committed.
        cleanup.enqueue(oldKey);
    }

    /** Fails the erasure on failure, so an erased account's file cannot stay public; call after deleting the row. */
    public void eraseFiles(String fullKey, String thumbKey, String smallKey) {
        for (String key : new String[]{fullKey, thumbKey, smallKey}) {
            if (key == null) continue;
            if (images.existsByFullKey(key) || images.existsByThumbKey(key) || images.existsBySmallKey(key)) continue;
            store.delete(key);
        }
    }

    private void delete(String key) {
        try {
            store.delete(key);
        } catch (RuntimeException e) {
            // An orphaned file costs a few kilobytes; failing the admin's crop over it would cost more.
            log.warn("Could not delete replaced product photo {}", key, e);
        }
    }

    /** width and height are the source photo's, kept on the row as original_width and original_height. */
    public record RenderedFiles(String fullKey, String smallKey, int fullWidth, int fullHeight, int width, int height) {
    }
}
