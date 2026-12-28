package pingai.productimage;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import pingai.productimage.catalog.CatalogListing;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface ProductImageSetRepository extends JpaRepository<ProductImageSet, String> {

    @Query("select s.ean from ProductImageSet s")
    List<String> findAllEans();

    @Query("select max(s.lastSeenOn) from ProductImageSet s")
    LocalDate findNewestArchiveDate();

    @Query(value = CatalogListing.MAIN_KEYS + ":since order by main_key", nativeQuery = true)
    List<String> findListedEans(@Param("since") LocalDate since);

    @Query("""
            select s from ProductImageSet s
            where s.reviewedAt is null or s.needsReview = true
            order by s.storeListings desc, s.ean
            """)
    Page<ProductImageSet> findToReview(Pageable page);

    @Query("""
            select s from ProductImageSet s
            where exists (select 1 from ProductImage i where i.ean = s.ean and i.status = :pending)
            order by s.storeListings desc, s.ean
            """)
    Page<ProductImageSet> findWithPending(@Param("pending") ImageStatus pending, Pageable page);

    @Query("""
            select s from ProductImageSet s
            where exists (select 1 from ProductImage i
                          where i.ean = s.ean and i.reportCount > 0 and i.status <> :hidden)
            order by s.storeListings desc, s.ean
            """)
    Page<ProductImageSet> findWithReports(@Param("hidden") ImageStatus hidden, Pageable page);

    // The three writes below carry their condition or value to the database, so a slower writer cannot undo an admin.

    @Modifying(flushAutomatically = true)
    @Transactional
    @Query("update ProductImageSet s set s.mainImageId = :imageId where s.ean = :ean and s.pinned = false")
    int pointUnpinnedMain(@Param("ean") String ean, @Param("imageId") UUID imageId);

    @Modifying(flushAutomatically = true)
    @Transactional
    @Query("update ProductImageSet s set s.mainImageId = :next where s.ean = :ean and s.mainImageId = :replaced")
    int replaceMain(@Param("ean") String ean, @Param("replaced") UUID replaced, @Param("next") UUID next);

    /** Writes the photo even when it already is the main one, which a changed-columns update would leave out. */
    @Modifying(flushAutomatically = true)
    @Transactional
    @Query("update ProductImageSet s set s.mainImageId = :imageId, s.pinned = true where s.ean = :ean")
    int pinMain(@Param("ean") String ean, @Param("imageId") UUID imageId);

    @Query("select count(s) from ProductImageSet s where s.reviewedAt is not null")
    long countReviewed();
}
