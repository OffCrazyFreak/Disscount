package pingai.productimage.jobs;

import java.util.UUID;

import pingai.productimage.openfoodfacts.OffDatabase;
import pingai.shared.BackgroundWork;
import pingai.productimage.render.ProductImageCleanupService;
import pingai.productimage.HiddenReason;
import pingai.productimage.ImageSource;
import pingai.productimage.ImageStatus;
import pingai.productimage.ProductImage;
import pingai.productimage.ProductImageRepository;
import pingai.productimage.ProductImageSet;
import pingai.productimage.ProductImageSetRepository;
import pingai.productimage.catalog.CatalogImportService;
import pingai.productimage.openfoodfacts.OffImageGoneException;
import pingai.productimage.openfoodfacts.OffImageUnavailableException;
import pingai.productimage.openfoodfacts.OpenFoodFactsClient;
import pingai.productimage.render.ProductImageRendering;
import pingai.shared.photo.FakePhotoStore;
import pingai.shared.photo.PhotoDecodeLimiter;
import pingai.shared.photo.PhotoStoreConfig;
import pingai.shared.photo.TestImages;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** An admin may act on a photo while the job is still downloading it; the job must not write its stale copy back. */
@DataJpaTest(showSql = false, properties = "product-images.jobs.enabled=true")
@Transactional(propagation = Propagation.NOT_SUPPORTED)
@Import({ProductImageJobs.class, ProductImageRendering.class, ProductImageCleanupService.class, BackgroundWork.class, PhotoDecodeLimiter.class, ProductImageJobsRenderTest.StoreConfig.class})
class ProductImageJobsStaleWriteTest {

    static final String EAN = "8076800195057";

    @Autowired ProductImageJobs jobs;
    @Autowired ProductImageRepository images;
    @Autowired ProductImageSetRepository sets;
    @Autowired @Qualifier(PhotoStoreConfig.PRODUCT_PHOTOS) FakePhotoStore publicStore;
    @MockitoBean OpenFoodFactsClient off;
    @MockitoBean CatalogImportService catalog;
    @MockitoBean OffSeedService seed;
    @MockitoBean IcecatSeedService icecat;

    UUID photoId;

    @BeforeEach
    void setUp() {
        images.deleteAll();
        sets.deleteAll();
        publicStore.objects.clear();
        photoId = images.save(ProductImage.builder().ean(EAN).source(ImageSource.OPEN_FOOD_FACTS)
                .status(ImageStatus.CANDIDATE).externalKey("front_hr").externalRev("4").lang("hr")
                .renderAttempts(2).build()).getId();
        sets.save(ProductImageSet.builder().ean(EAN).storeListings(900).mainImageId(photoId).build());
    }

    @Test
    void aGoneDownloadDoesNotTurnAnAdminHideIntoAJobSkip() {
        when(off.download(anyString())).thenAnswer(call -> {
            adminHides();
            throw new OffImageGoneException("url", 404);
        });

        jobs.renderMainPhotos();

        assertAdminHideStands();
    }

    @Test
    void aRefusedDownloadDoesNotUndoAnAdminHide() {
        when(off.download(anyString())).thenAnswer(call -> {
            adminHides();
            throw new OffImageUnavailableException("url", 403);
        });

        jobs.renderMainPhotos();

        assertAdminHideStands();
        assertThat(images.findById(photoId)).get().satisfies(i -> {
            assertThat(i.getRenderAttempts()).isEqualTo(2);
            assertThat(i.getRenderRetryAt()).isNull();
        });
    }

    @Test
    void aFinishedCopyDoesNotPublishAPhotoAnAdminHid() {
        when(off.download(anyString())).thenAnswer(call -> {
            adminHides();
            return TestImages.jpeg(300, 200);
        });

        jobs.renderMainPhotos();

        assertAdminHideStands();
        assertThat(images.findById(photoId)).get().extracting(ProductImage::isRendered).isEqualTo(false);
        assertThat(publicStore.objects).isEmpty();
    }

    @Test
    void aCopiedPhotoForgetsItsEarlierFailedAttempts() {
        when(off.download(anyString())).thenReturn(TestImages.jpeg(300, 200));

        jobs.renderMainPhotos();

        assertThat(images.findById(photoId)).get().satisfies(i -> {
            assertThat(i.getStatus()).isEqualTo(ImageStatus.VERIFIED);
            assertThat(i.getRenderAttempts()).isNull();
        });
    }

    @Test
    void aCopyFromOneDatabaseIsDroppedWhenTheRowMovedToAnother() {
        when(off.download(anyString())).thenAnswer(call -> {
            ProductImage image = images.findById(photoId).orElseThrow();
            image.setOffDatabase(OffDatabase.BEAUTY);
            images.save(image);
            return TestImages.jpeg(300, 200);
        });

        jobs.renderMainPhotos();

        assertThat(images.findById(photoId)).get().extracting(ProductImage::isRendered).isEqualTo(false);
        assertThat(publicStore.objects).isEmpty();
    }

    @Test
    void aSisterHostThatIsDownStepsAsideWithoutCostingThePhotoAnAttempt() {
        ProductImage image = images.findById(photoId).orElseThrow();
        image.setOffDatabase(OffDatabase.BEAUTY);
        images.save(image);
        when(off.download(anyString())).thenThrow(new OffImageUnavailableException("url", 503));

        UUID other = images.save(ProductImage.builder().ean("4008429000000").source(ImageSource.OPEN_FOOD_FACTS)
                .offDatabase(OffDatabase.BEAUTY).status(ImageStatus.CANDIDATE).externalKey("front_hr").externalRev("1")
                .build()).getId();
        sets.save(ProductImageSet.builder().ean("4008429000000").storeListings(1).mainImageId(other).build());

        jobs.renderMainPhotos();

        // One request for the whole database, whose other photos wait less long than the one that failed.
        verify(off).download(anyString());
        assertThat(images.findById(other).orElseThrow().getRenderRetryAt())
                .isBefore(images.findById(photoId).orElseThrow().getRenderRetryAt());
        assertThat(images.findById(photoId)).get().satisfies(i -> {
            assertThat(i.getRenderRetryAt()).isNotNull();
            assertThat(i.getRenderAttempts()).isEqualTo(2);
        });
    }

    @Test
    void anOpenIcecatHostThatIsDownDoesNotHoldBackOpenFoodFacts() {
        String url = "https://images.icecat.biz/img/gallery/abc.jpg";
        UUID icecatId = images.save(ProductImage.builder().ean("4008429000000").source(ImageSource.OPEN_ICECAT)
                .status(ImageStatus.CANDIDATE).externalKey("1").sourceUrl(url).build()).getId();
        sets.save(ProductImageSet.builder().ean("4008429000000").storeListings(1_000_000).mainImageId(icecatId).build());
        when(off.download(anyString())).thenThrow(new OffImageUnavailableException("url", 503));

        jobs.renderMainPhotos();

        verify(off).download(url);
        verify(off, times(2)).download(anyString());
        assertThat(images.findById(icecatId).orElseThrow().getRenderRetryAt()).isNotNull();
    }

    private void adminHides() {
        ProductImage image = images.findById(photoId).orElseThrow();
        image.setStatus(ImageStatus.HIDDEN);
        image.setHiddenReason(HiddenReason.ADMIN);
        images.save(image);
    }

    private void assertAdminHideStands() {
        assertThat(images.findById(photoId)).get().satisfies(i -> {
            assertThat(i.getStatus()).isEqualTo(ImageStatus.HIDDEN);
            assertThat(i.getHiddenReason()).isEqualTo(HiddenReason.ADMIN);
            assertThat(i.getRenderedAt()).isNull();
        });
    }
}
