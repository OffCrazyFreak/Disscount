package pingai.productimage;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import pingai.productimage.openfoodfacts.OffDatabase;
import pingai.shared.BackgroundWork;
import pingai.productimage.render.ProductImageCleanupService;
import pingai.config.UploadLimitConfig;
import pingai.productimage.ProductImageDtos.AdminImageDto;
import pingai.productimage.ProductImageDtos.AdminProductDto;
import pingai.productimage.ProductImageDtos.AdminQueuePageDto;
import pingai.productimage.ProductImageDtos.CropDto;
import pingai.productimage.ProductImageDtos.ProductImagesDto;
import pingai.productimage.jobs.OffCandidateWriter;
import pingai.productimage.openfoodfacts.OffProductPhotos;
import pingai.productimage.openfoodfacts.OpenFoodFactsClient;
import pingai.productimage.render.ProductImageRendering;
import pingai.shared.photo.FakePhotoStore;
import pingai.shared.photo.PhotoDecodeLimiter;
import pingai.shared.errors.BadRequestException;
import pingai.shared.photo.PhotoStoreConfig;
import pingai.shared.photo.PhotoValidator;
import pingai.shared.errors.ServiceUnavailableException;
import pingai.shared.photo.TestImages;
import pingai.shared.Timestamps;
import pingai.user.ActiveUsers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@DataJpaTest(showSql = false)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
@Import({ProductImageQueryService.class, ListedEans.class, ProductImageWriteService.class, ProductImageUploadWriter.class, ProductImageAdminService.class,
        ProductImageViews.class, ProductImageRendering.class, ProductImageCleanupService.class, BackgroundWork.class, ProductImageRemoval.class, OffCandidateWriter.class, UploadLimitConfig.class,
        PhotoValidator.class, PhotoDecodeLimiter.class, ProductImageServiceTest.StoreConfig.class})
class ProductImageServiceTest {

    static final String EAN = "8076800195057";

    @TestConfiguration
    static class StoreConfig {
        // The card store sits in the same context so the tests can prove product photos never reach it.
        @Bean
        FakePhotoStore photoStore() {
            return new FakePhotoStore();
        }

        @Bean
        FakePhotoStore productOriginalStore() {
            return new FakePhotoStore();
        }

        @Bean
        FakePhotoStore productImageStore() {
            return new FakePhotoStore();
        }
    }

    @Autowired ProductImageQueryService queries;
    @Autowired ListedEans listed;
    @Autowired ProductImageWriteService writes;
    @Autowired ProductImageAdminService admin;
    @Autowired ProductImageRepository images;
    @Autowired ProductImageSetRepository sets;
    @Autowired ProductImageReportRepository reports;
    @Autowired @Qualifier(PhotoStoreConfig.PRODUCT_ORIGINALS) FakePhotoStore originals;
    @Autowired @Qualifier(PhotoStoreConfig.CARD_PHOTOS) FakePhotoStore cardPhotos;
    @Autowired @Qualifier(PhotoStoreConfig.PRODUCT_PHOTOS) FakePhotoStore publicStore;
    @Autowired OffCandidateWriter candidates;
    @Autowired PlatformTransactionManager transactions;
    @MockitoBean ActiveUsers activeUsers;
    @MockitoBean OpenFoodFactsClient off;

    final UUID ana = UUID.randomUUID();
    final UUID marko = UUID.randomUUID();
    final UUID adminId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        reports.deleteAll();
        images.deleteAll();
        sets.deleteAll();
        originals.objects.clear();
        originals.enabled = true;
        cardPhotos.objects.clear();
        cardPhotos.enabled = true;
        publicStore.objects.clear();
        when(activeUsers.isActiveAdmin(adminId)).thenReturn(true);
        // Every account here is old enough to confirm; ProductImageConfirmationTest covers a young one.
        when(activeUsers.hasAccountAgeAtLeast(any(), any())).thenReturn(true);
    }

    @Test
    void userPhotoIsUnconfirmedButShownWhileItIsTheMainPhoto() {
        ProductImagesDto shown = writes.upload(ana, EAN, jpeg());

        ProductImage stored = images.findByEanOrderByCreatedAtAsc(EAN).get(0);
        assertThat(stored.getStatus()).isEqualTo(ImageStatus.PENDING);
        assertThat(stored.getSource()).isEqualTo(ImageSource.USER);
        assertThat(shown.images()).singleElement().satisfies(i -> {
            assertThat(i.status()).isEqualTo("PENDING");
            assertThat(i.smallUrl()).startsWith("https://images.test/products/" + EAN + "/");
        });
        assertThat(sets.findById(EAN)).get().satisfies(s -> {
            assertThat(s.getMainImageId()).isEqualTo(stored.getId());
            assertThat(s.isNeedsReview()).isTrue();
        });
        assertThat(originals.objects.keySet()).singleElement().asString().startsWith("product-originals/" + EAN + "/");
        assertThat(cardPhotos.objects).isEmpty();
        // The full file and the small list file.
        assertThat(publicStore.objects).hasSize(2);
    }

    @Test
    void aChainKeyGetsPhotosInAFolderNamedByItsHashAndNeverAsksOpenFoodFacts() {
        String key = "branka:3544/341 200";
        ProductImagesDto shown = writes.upload(ana, key, jpeg());

        assertThat(shown.ean()).isEqualTo(key);
        assertThat(queries.forProduct(key).images()).hasSize(1);
        assertThat(queries.thumbnails(List.of(key)).thumbnails()).containsKey(key);
        assertThat(originals.objects.keySet()).allSatisfy(stored -> assertThat(stored).doesNotContain("branka", " ")
                .matches("[a-z-]+/key-[0-9a-f]{32}/[0-9a-f-]+\\.jpg"));
        assertThat(publicStore.objects.keySet()).allSatisfy(stored -> assertThat(stored).contains("/key-"));

        admin.refreshFromOpenFoodFacts(adminId, key);
        verifyNoInteractions(off);
    }

    @Test
    void refusesAKeyThatIsNeitherABarcodeNorAChainKey() {
        assertThatThrownBy(() -> queries.forProduct("not a key")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> queries.forProduct("konzum:" + "1".repeat(44))).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> queries.forProduct("konzum:\u202Eabc")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> queries.forProduct("konzum:12\u0085")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> queries.forProduct("konzum:\u2000\u00A0")).isInstanceOf(BadRequestException.class);
        assertThat(queries.forProduct("1234567890123456").ean()).isEqualTo("1234567890123456");
    }

    @Test
    void withoutTheOriginalsFolderUploadsAreUnavailableWhileOpenFoodFactsPhotosAndReadsKeepWorking() {
        ProductImage candidate = candidate("front_hr", "3570", "hr");
        when(off.download(anyString())).thenReturn(TestImages.jpeg(300, 200));
        originals.enabled = false;

        assertThatThrownBy(() -> writes.upload(ana, EAN, jpeg()))
                .isInstanceOf(ServiceUnavailableException.class)
                .hasMessage("error.productImage.unavailable");

        admin.setMain(adminId, EAN, candidate.getId());
        assertThat(images.findById(candidate.getId())).get().extracting(ProductImage::isRendered).isEqualTo(true);
        assertThat(queries.forProduct(EAN).images()).singleElement()
                .satisfies(i -> assertThat(i.source()).isEqualTo("OPEN_FOOD_FACTS"));
        assertThat(originals.objects).isEmpty();
    }

    @Test
    void withoutTheOriginalsFolderAUserPhotoStaysShownButCannotBeCroppedOrOpened() {
        writes.upload(ana, EAN, jpeg());
        ProductImage photo = images.findByEanOrderByCreatedAtAsc(EAN).get(0);
        originals.enabled = false;

        assertThatThrownBy(() -> admin.crop(adminId, photo.getId(), 0, new CropDto(10, 10, 100, 80)))
                .isInstanceOf(ServiceUnavailableException.class)
                .hasMessage("error.productImage.unavailable");
        assertThatThrownBy(() -> admin.original(adminId, photo.getId()))
                .isInstanceOf(ServiceUnavailableException.class)
                .hasMessage("error.productImage.unavailable");
        assertThat(queries.forProduct(EAN).images()).singleElement()
                .satisfies(i -> assertThat(i.fullUrl()).endsWith(photo.getFullKey()));
    }

    @Test
    void aPhotoRenderedBeforeTheSmallFileServesItsThumbAsTheSmallOne() {
        writes.upload(ana, EAN, jpeg());
        ProductImage photo = images.findByEanOrderByCreatedAtAsc(EAN).get(0);
        assertThat(queries.forProduct(EAN).images()).singleElement().satisfies(i -> {
            assertThat(i.smallUrl()).endsWith(photo.getSmallKey());
            assertThat(i.fullWidth()).isEqualTo(photo.getFullWidth());
        });

        photo.setSmallKey(null);
        photo.setThumbKey("products/" + EAN + "/older-thumb.jpg");
        images.save(photo);
        assertThat(queries.forProduct(EAN).images()).singleElement()
                .satisfies(i -> assertThat(i.smallUrl()).endsWith(photo.getThumbKey()));
    }

    @Test
    void uploadsDoNotDependOnTheCardPhotoStore() {
        cardPhotos.enabled = false;

        writes.upload(ana, EAN, jpeg());

        assertThat(originals.objects).hasSize(1);
        assertThat(cardPhotos.objects).isEmpty();
    }

    @Test
    void aSecondUsersPhotoConfirmsTheFirstAndWaitsForItsOwnConfirmation() {
        writes.upload(ana, EAN, jpeg());
        ProductImagesDto shown = writes.upload(marko, EAN, jpeg());

        List<ProductImage> all = images.findByEanOrderByCreatedAtAsc(EAN);
        assertThat(all.get(0).getStatus()).isEqualTo(ImageStatus.VERIFIED);
        assertThat(all.get(0).getConfirmedById()).isEqualTo(marko);
        assertThat(all.get(1).getStatus()).isEqualTo(ImageStatus.PENDING);
        // Marko's photo is unconfirmed and not the main one, so users do not see it yet.
        assertThat(shown.images()).extracting(i -> i.id()).containsExactly(all.get(0).getId());
    }

    @Test
    void theSameUserCannotConfirmTheirOwnPhoto() {
        writes.upload(ana, EAN, jpeg());
        writes.upload(ana, EAN, jpeg());

        assertThat(images.findByEanOrderByCreatedAtAsc(EAN)).allMatch(i -> i.getStatus() == ImageStatus.PENDING);
    }

    @Test
    void anUnconfirmedUploadDoesNotTakeMainFromAnOpenFoodFactsFrontWaitingToBeCopied() {
        ProductImage front = candidate("front_hr", "4", "hr");

        writes.upload(ana, EAN, jpeg());

        assertThat(sets.findById(EAN)).get().extracting(ProductImageSet::getMainImageId).isEqualTo(front.getId());
    }

    @Test
    void adminPhotoIsVerifiedPinnedAndShownFirst() {
        writes.upload(ana, EAN, jpeg());
        ProductImagesDto shown = writes.upload(adminId, EAN, jpeg());

        ProductImageSet set = sets.findById(EAN).orElseThrow();
        assertThat(set.isPinned()).isTrue();
        assertThat(set.getReviewedAt()).isNotNull();
        assertThat(shown.images().get(0).source()).isEqualTo("ADMIN");
        assertThat(shown.images().get(0).status()).isEqualTo("VERIFIED");
    }

    @Test
    void aWebpUploadIsKeptAsAJpegOriginal() {
        MockMultipartFile webp = new MockMultipartFile("photo", "p.webp", "image/webp", TestImages.webp(64, 48));

        writes.upload(ana, EAN, webp);

        ProductImage stored = images.findByEanOrderByCreatedAtAsc(EAN).get(0);
        assertThat(stored.getOriginalKey()).endsWith(".jpg");
        assertThat(stored.getOriginalWidth()).isEqualTo(64);
        assertThat(originals.objects.get(stored.getOriginalKey())).startsWith((byte) 0xFF, (byte) 0xD8);
    }

    @Test
    void reportsCountOncePerUserAndFlagTheProduct() {
        writes.upload(ana, EAN, jpeg());
        UUID imageId = images.findByEanOrderByCreatedAtAsc(EAN).get(0).getId();
        sets.findById(EAN).ifPresent(s -> {
            s.setNeedsReview(false);
            sets.save(s);
        });

        writes.report(marko, imageId);
        writes.report(marko, imageId);

        assertThat(images.findById(imageId)).get().satisfies(i -> {
            assertThat(i.getReportCount()).isEqualTo(1);
            assertThat(i.getFlaggedAt()).isNotNull();
        });
        assertThat(sets.findById(EAN).orElseThrow().isNeedsReview()).isTrue();

        admin.setStatus(adminId, imageId, "VERIFIED");
        assertThat(images.findById(imageId).orElseThrow().getReportCount()).isZero();
        assertThat(reports.count()).isZero();
    }

    @Test
    void choosingAnOpenFoodFactsCandidateCopiesItAndPinsIt() {
        ProductImage candidate = candidate("front_hr", "3570", "hr");
        when(off.download(anyString())).thenReturn(TestImages.jpeg(300, 200));

        AdminProductDto product = admin.setMain(adminId, EAN, candidate.getId());

        ProductImage copied = images.findById(candidate.getId()).orElseThrow();
        assertThat(copied.getStatus()).isEqualTo(ImageStatus.VERIFIED);
        assertThat(copied.isRendered()).isTrue();
        assertThat(product.pinned()).isTrue();
        assertThat(product.images()).filteredOn(AdminImageDto::main).extracting(AdminImageDto::id).containsExactly(candidate.getId());
        assertThat(queries.forProduct(EAN).images()).singleElement()
                .satisfies(i -> assertThat(i.source()).isEqualTo("OPEN_FOOD_FACTS"));
    }

    @Test
    void refreshAddsEveryOpenFoodFactsPhotoAndPrefersTheCroatianFront() {
        candidate("front_en", "3881", "en");
        when(off.fetchPhotos(EAN)).thenReturn(Optional.of(new OffProductPhotos(
                List.of(new OffProductPhotos.Photo("front_hr", "3570", "hr", "44"),
                        new OffProductPhotos.Photo("front_en", "3900", "en", "117")),
                List.of(new OffProductPhotos.Photo("raw:2", null, null, "2")))));

        AdminProductDto product = admin.refreshFromOpenFoodFacts(adminId, EAN);

        assertThat(product.images()).hasSize(3);
        ProductImage hr = images.findByEanAndSourceAndExternalKey(EAN, ImageSource.OPEN_FOOD_FACTS, "front_hr").orElseThrow();
        assertThat(product.images()).filteredOn(AdminImageDto::main).extracting(AdminImageDto::id).containsExactly(hr.getId());
        assertThat(images.findByEanAndSourceAndExternalKey(EAN, ImageSource.OPEN_FOOD_FACTS, "front_en"))
                .get().extracting(ProductImage::getExternalRev).isEqualTo("3900");
        assertThat(sets.findById(EAN)).get().extracting(ProductImageSet::getOffDetailsFetchedAt).isNotNull();
        // Nothing is copied yet, so users still see no photo.
        assertThat(queries.forProduct(EAN).images()).isEmpty();
    }

    @Test
    void hidingTheMainPhotoHandsTheChoiceBackToTheAutomaticPick() {
        writes.upload(ana, EAN, jpeg());
        writes.upload(marko, EAN, jpeg());
        UUID markos = images.findByEanOrderByCreatedAtAsc(EAN).get(1).getId();
        UUID anas = images.findByEanOrderByCreatedAtAsc(EAN).get(0).getId();
        admin.setMain(adminId, EAN, markos);

        AdminProductDto product = admin.setStatus(adminId, markos, "HIDDEN");

        assertThat(product.pinned()).isFalse();
        assertThat(product.images()).filteredOn(AdminImageDto::main).extracting(AdminImageDto::id).containsExactly(anas);
        assertThat(queries.forProduct(EAN).images()).extracting(i -> i.id()).containsExactly(anas);
    }

    @Test
    void cropRendersAgainFromTheOriginalAndRejectsAreasOutsideIt() {
        writes.upload(ana, EAN, jpeg());
        ProductImage photo = images.findByEanOrderByCreatedAtAsc(EAN).get(0);
        String before = photo.getFullKey();

        admin.crop(adminId, photo.getId(), 0, new CropDto(10, 10, 100, 80));

        ProductImage cropped = images.findById(photo.getId()).orElseThrow();
        assertThat(cropped.getFullKey()).isNotEqualTo(before);
        assertThat(cropped.getStatus()).isEqualTo(ImageStatus.VERIFIED);
        assertThat(publicStore.objects).doesNotContainKey(before).hasSize(2);
        assertThatThrownBy(() -> admin.crop(adminId, photo.getId(), 0, new CropDto(0, 0, 5000, 80)))
                .hasMessage("error.productImage.crop");
    }

    @Test
    void queueListsUnreviewedProductsMostWidelySoldFirst() {
        sets.save(ProductImageSet.builder().ean("3856021300547").storeListings(40).build());
        sets.save(ProductImageSet.builder().ean("5449000000996").storeListings(900).build());
        sets.save(ProductImageSet.builder().ean(EAN).storeListings(500).build());
        admin.reviewed(adminId, EAN);

        AdminQueuePageDto page = admin.queue(adminId, "todo", PageRequest.of(0, 10));

        assertThat(page.items()).extracting(i -> i.ean()).containsExactly("5449000000996", "3856021300547");
        assertThat(page.reviewedCount()).isEqualTo(1);
        assertThatThrownBy(() -> admin.queue(adminId, "nope", PageRequest.of(0, 10))).hasMessage("error.productImage.invalidFilter");
    }

    @Test
    void thumbnailsListOnlyProductsWithAShownMainPhoto() {
        writes.upload(ana, EAN, jpeg());
        candidate("front_en", "1129", "en");

        assertThat(queries.thumbnails(List.of(EAN, "5449000000996")).thumbnails()).containsOnlyKeys(EAN);
    }

    @Test
    void aPhotoOfAPaddedCodeIsStoredUnderTheBareCodeAndFoundByEitherSpelling() {
        writes.upload(ana, "0" + EAN, jpeg());

        assertThat(images.findByEanOrderByCreatedAtAsc(EAN)).hasSize(1);
        assertThat(queries.forProduct(EAN).images()).hasSize(1);
        assertThat(queries.thumbnails(List.of(EAN, "0" + EAN)).thumbnails()).containsOnlyKeys(EAN, "0" + EAN);
    }

    @Test
    void thumbnailsPointAtTheSmallListFileAndFallBackToTheThumbForOlderPhotos() {
        writes.upload(ana, EAN, jpeg());
        assertThat(queries.thumbnails(List.of(EAN)).thumbnails().get(EAN)).endsWith("-small.webp");

        ProductImage older = images.findByEanOrderByCreatedAtAsc(EAN).getFirst();
        older.setSmallKey(null);
        older.setThumbKey("products/" + EAN + "/older-thumb.jpg");
        images.save(older);

        assertThat(queries.thumbnails(List.of(EAN)).thumbnails().get(EAN)).endsWith("older-thumb.jpg");
    }

    @Test
    void aMalformedEanIsLeftOutOfThumbnailsInsteadOfFailingTheBatch() {
        writes.upload(ana, EAN, jpeg());

        assertThat(queries.thumbnails(List.of("abc", EAN)).thumbnails()).containsOnlyKeys(EAN);
    }

    @Test
    void aFrontTheJobSkippedComesBackWhenOpenFoodFactsHasANewVersion() {
        ProductImage front = candidate("front_hr", "4", "hr");
        front.setStatus(ImageStatus.HIDDEN);
        front.setHiddenReason(HiddenReason.JOB_SKIPPED);
        front.setRenderRetryAt(Timestamps.nowUtc().plusHours(1));
        front.setRenderAttempts(5);
        images.save(front);

        candidates.upsert(OffDatabase.FOOD, EAN, "front_hr", "4", "hr");
        assertThat(images.findById(front.getId())).get().extracting(ProductImage::getStatus).isEqualTo(ImageStatus.HIDDEN);

        candidates.upsert(OffDatabase.FOOD, EAN, "front_hr", "5", "hr");
        assertThat(images.findById(front.getId())).get().satisfies(i -> {
            assertThat(i.getStatus()).isEqualTo(ImageStatus.CANDIDATE);
            assertThat(i.getExternalRev()).isEqualTo("5");
            assertThat(i.getHiddenReason()).isNull();
            assertThat(i.getRenderRetryAt()).isNull();
            assertThat(i.getRenderAttempts()).isNull();
        });
    }

    @Test
    void aFrontTheAdminHidStaysHiddenWhenOpenFoodFactsHasANewVersion() {
        ProductImage front = candidate("front_hr", "4", "hr");
        admin.setStatus(adminId, front.getId(), "HIDDEN");

        candidates.upsert(OffDatabase.FOOD, EAN, "front_hr", "5", "hr");

        assertThat(images.findById(front.getId())).get().satisfies(i -> {
            assertThat(i.getStatus()).isEqualTo(ImageStatus.HIDDEN);
            assertThat(i.getHiddenReason()).isEqualTo(HiddenReason.ADMIN);
        });
    }

    @Test
    void aFrontHiddenBeforeReasonsWereRecordedCountsAsTheAdminsChoice() {
        ProductImage front = candidate("front_hr", "4", "hr");
        front.setStatus(ImageStatus.HIDDEN);
        images.save(front);

        candidates.upsert(OffDatabase.FOOD, EAN, "front_hr", "5", "hr");

        assertThat(images.findById(front.getId())).get().extracting(ProductImage::getStatus).isEqualTo(ImageStatus.HIDDEN);
    }

    @Test
    void aHiddenCopiedPhotoStaysHiddenWhenOpenFoodFactsHasANewVersion() {
        ProductImage front = candidate("front_hr", "4", "hr");
        when(off.download(anyString())).thenReturn(TestImages.jpeg(300, 200));
        admin.setMain(adminId, EAN, front.getId());
        admin.setStatus(adminId, front.getId(), "HIDDEN");

        candidates.upsert(OffDatabase.FOOD, EAN, "front_hr", "5", "hr");

        assertThat(images.findById(front.getId())).get().satisfies(i -> {
            assertThat(i.getStatus()).isEqualTo(ImageStatus.HIDDEN);
            assertThat(i.getExternalRev()).isEqualTo("4");
        });
    }

    @Test
    void aRolledBackCropKeepsTheFilesTheStoredRowStillPointsAt() {
        writes.upload(ana, EAN, jpeg());
        ProductImage photo = images.findByEanOrderByCreatedAtAsc(EAN).get(0);

        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            admin.crop(adminId, photo.getId(), 0, new CropDto(10, 10, 100, 80));
            status.setRollbackOnly();
        });

        assertThat(images.findById(photo.getId())).get().extracting(ProductImage::getFullKey).isEqualTo(photo.getFullKey());
        assertThat(publicStore.objects).containsKeys(photo.getFullKey(), photo.getSmallKey());
    }

    @Test
    // This JPA slice has no worker migrations. The PostgreSQL catalogue tests cover actual link changes.
    @Sql(statements = {
            "create schema if not exists catalogue",
            "create view if not exists catalogue.current_link as select cast(null as varchar) as member_key, "
                    + "cast(null as varchar) as product_key where false"
    })
    void listedEansHoldProductsPricedInTheLastFourteenArchives() {
        LocalDate newest = LocalDate.of(2026, 11, 20);
        sets.save(ProductImageSet.builder().ean("5449000000996").chainCount(1).storeListings(1).lastSeenOn(newest).build());
        sets.save(ProductImageSet.builder().ean(EAN).chainCount(3).storeListings(40).lastSeenOn(newest.minusDays(13)).build());
        // Listed in a chain's products.csv but never priced in a store.
        sets.save(ProductImageSet.builder().ean("3856021300547").chainCount(1).storeListings(0).build());
        sets.save(ProductImageSet.builder().ean("3856021300554").chainCount(1).storeListings(5).lastSeenOn(newest.minusDays(14)).build());

        assertThat(listed.current().eans()).containsExactly("5449000000996", EAN);
    }

    private ProductImage candidate(String key, String rev, String lang) {
        String ean = "front_en".equals(key) && "1129".equals(rev) ? "5449000000996" : EAN;
        ProductImage image = images.save(ProductImage.builder().ean(ean).source(ImageSource.OPEN_FOOD_FACTS)
                .status(ImageStatus.CANDIDATE).externalKey(key).externalRev(rev).lang(lang).build());
        ProductImageSet set = sets.findById(ean).orElseGet(() -> ProductImageSet.builder().ean(ean).build());
        set.setMainImageId(image.getId());
        sets.save(set);
        return image;
    }

    private static MockMultipartFile jpeg() {
        return new MockMultipartFile("photo", "p.jpg", "image/jpeg", TestImages.jpeg(400, 300));
    }
}
