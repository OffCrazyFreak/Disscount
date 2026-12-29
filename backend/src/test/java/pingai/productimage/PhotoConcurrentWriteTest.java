package pingai.productimage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import javax.sql.DataSource;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;

import pingai.productimage.openfoodfacts.OpenFoodFactsClient;
import pingai.user.ActiveUsers;
import pingai.productimage.render.ProductImageRendering;
import pingai.shared.photo.TestImages;
import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;

/** A write while the other side's change is still uncommitted; only a real server waits and looks again. */
@MigratedPostgres
class PhotoConcurrentWriteTest extends FullStackTest {

    private static final String EAN = "3850000000301";

    @Autowired ProductImageRepository images;
    @Autowired ProductImageSetRepository sets;
    @Autowired ProductImageRendering rendering;
    @Autowired ProductImageAdminService admin;
    @Autowired TransactionTemplate tx;
    @Autowired DataSource dataSource;
    @MockitoBean OpenFoodFactsClient off;
    @MockitoBean ActiveUsers activeUsers;

    @AfterEach
    void clear() {
        sets.deleteById(EAN);
        images.deleteAll(images.findByEanOrderByCreatedAtAsc(EAN));
    }

    @Test
    void aPhotoHiddenWhileItsCopyIsWrittenStaysHidden() throws Exception {
        ProductImage loaded = images.saveAndFlush(photo("maker"));
        when(off.download(anyString())).thenReturn(TestImages.jpeg(300, 200));

        CompletableFuture<Void> job = whileOtherHolds(
                "update app.product_image set status = 'HIDDEN', hidden_reason = 'ADMIN' where id = ?",
                loaded.getId(), () -> rendering.renderCandidate(loaded));
        job.get(30, TimeUnit.SECONDS);

        ProductImage after = images.findById(loaded.getId()).orElseThrow();
        assertThat(after.getStatus()).isEqualTo(ImageStatus.HIDDEN);
        assertThat(after.getFullKey()).isNull();
    }

    @Test
    void aMainPhotoPinnedWhileAnImportPicksStaysPinned() throws Exception {
        ProductImage chosen = images.saveAndFlush(photo("chosen"));
        ProductImage imported = images.saveAndFlush(photo("imported"));
        sets.saveAndFlush(ProductImageSet.builder().ean(EAN).mainImageId(chosen.getId()).build());

        CompletableFuture<Void> job = whileOtherHolds(
                "update app.product_image_set set pinned = true where main_image_id = ?",
                chosen.getId(), () -> sets.pointUnpinnedMain(EAN, imported.getId()));
        job.get(30, TimeUnit.SECONDS);

        assertThat(sets.findById(EAN).orElseThrow().getMainImageId()).isEqualTo(chosen.getId());
    }

    @Test
    void anAdminPinningTheMainPhotoKeepsItWhenAnImportChangedItMeanwhile() throws Exception {
        when(activeUsers.isActiveAdmin(any())).thenReturn(true);
        ProductImage chosen = images.saveAndFlush(copied("chosen"));
        ProductImage imported = images.saveAndFlush(photo("imported"));
        sets.saveAndFlush(ProductImageSet.builder().ean(EAN).mainImageId(chosen.getId()).build());

        CompletableFuture<Void> pin = whileOtherHolds(
                "update app.product_image_set set main_image_id = '" + imported.getId() + "' where main_image_id = ?",
                chosen.getId(), () -> admin.setMain(UUID.randomUUID(), EAN, chosen.getId()));
        pin.get(30, TimeUnit.SECONDS);

        ProductImageSet after = sets.findById(EAN).orElseThrow();
        assertThat(after.isPinned()).isTrue();
        assertThat(after.getMainImageId()).isEqualTo(chosen.getId());
    }

    private static ProductImage copied(String key) {
        ProductImage image = photo(key);
        image.setStatus(ImageStatus.VERIFIED);
        image.setFullKey("full/" + key);
        image.setSmallKey("small/" + key);
        return image;
    }

    /** Starts the job while the other writer's update is uncommitted, and commits once the job has had time to reach it. */
    private CompletableFuture<Void> whileOtherHolds(String update, UUID id, Runnable work) {
        return tx.execute(status -> {
            new JdbcTemplate(dataSource).update(update, id);
            CompletableFuture<Void> job = CompletableFuture.runAsync(work);
            pause();
            return job;
        });
    }

    private static void pause() {
        try {
            Thread.sleep(3_000);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static ProductImage photo(String key) {
        return ProductImage.builder().ean(EAN).source(ImageSource.OPEN_ICECAT).status(ImageStatus.CANDIDATE)
                .externalKey(key).sourceUrl("https://images.icecat.biz/" + key + ".jpg")
                .createdAt(LocalDateTime.of(2026, 12, 27, 12, 0)).build();
    }
}
