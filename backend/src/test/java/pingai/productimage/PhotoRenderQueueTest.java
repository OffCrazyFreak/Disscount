package pingai.productimage;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDateTime;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.transaction.annotation.Transactional;

import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;

/** The render queues are Postgres queries, so only a real server can run them. */
@MigratedPostgres
@Transactional
class PhotoRenderQueueTest extends FullStackTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 27, 12, 0);

    @Autowired ProductImageRepository images;
    @Autowired ProductImageSetRepository sets;

    @Test
    void newMainPhotosWaitMostWidelySoldFirst() {
        ProductImage rare = main("3850000000101", 5, photo("3850000000101").status(ImageStatus.CANDIDATE));
        ProductImage popular = main("3850000000102", 900, photo("3850000000102").status(ImageStatus.CANDIDATE));
        main("3850000000103", 950, photo("3850000000103").status(ImageStatus.CANDIDATE).renderRetryAt(NOW.plusHours(1)));
        main("3850000000104", 960, photo("3850000000104").status(ImageStatus.CANDIDATE).fullKey("full/4"));
        images.saveAndFlush(photo("3850000000101").status(ImageStatus.CANDIDATE).externalKey("raw:2").build());

        assertThat(images.findUnrenderedMains(ImageStatus.CANDIDATE, NOW, PageRequest.of(0, 10)))
                .extracting(ProductImage::getId).containsExactly(popular.getId(), rare.getId());
        assertThat(images.findUnrenderedMains(ImageStatus.CANDIDATE, NOW, PageRequest.of(0, 1))).hasSize(1);
    }

    @Test
    void olderPhotosWaitUntilTheyHaveTheNewFilesOrFailedTooOften() {
        ProductImage rare = main("3850000000111", 5, older("3850000000111").status(ImageStatus.PENDING));
        ProductImage popular = main("3850000000112", 900, older("3850000000112").renderAttempts(1));
        main("3850000000113", 950, older("3850000000113").renderAttempts(3));
        main("3850000000114", 960, older("3850000000114").fullWidth(1600));
        main("3850000000115", 970, older("3850000000115").status(ImageStatus.HIDDEN));

        assertThat(images.findRenderedBeforeCurrentFiles(List.of(ImageStatus.VERIFIED, ImageStatus.PENDING), 3, NOW,
                PageRequest.of(0, 10)))
                .extracting(ProductImage::getId).containsExactly(popular.getId(), rare.getId());
    }

    private static ProductImage.ProductImageBuilder older(String ean) {
        return photo(ean).status(ImageStatus.VERIFIED).fullKey("full/" + ean);
    }

    private static ProductImage.ProductImageBuilder photo(String ean) {
        return ProductImage.builder().ean(ean).source(ImageSource.OPEN_FOOD_FACTS).externalKey("front_hr").createdAt(NOW);
    }

    private ProductImage main(String ean, int storeListings, ProductImage.ProductImageBuilder photo) {
        ProductImage saved = images.saveAndFlush(photo.build());
        sets.saveAndFlush(ProductImageSet.builder().ean(ean).storeListings(storeListings).mainImageId(saved.getId()).build());

        return saved;
    }
}
