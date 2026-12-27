package pingai.productimage;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import pingai.productimage.openfoodfacts.OffDatabase;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

public interface ProductImageRepository extends JpaRepository<ProductImage, UUID> {

    List<ProductImage> findByEanOrderByCreatedAtAsc(String ean);

    Optional<ProductImage> findByEanAndSourceAndExternalKey(String ean, ImageSource source, String externalKey);

    List<ProductImage> findByEanAndStatusAndContributorIdNot(String ean, ImageStatus status, UUID contributorId);

    List<ProductImage> findByEanIn(Collection<String> eans);

    boolean existsByFullKey(String fullKey);

    // REQUIRES_NEW because an after-rollback callback joining the finished transaction could not read.
    @Transactional(propagation = Propagation.REQUIRES_NEW, readOnly = true)
    @Query("""
            select count(i) > 0 from ProductImage i
            where i.originalKey = :key or i.fullKey = :key or i.thumbKey = :key or i.smallKey = :key
            """)
    boolean anyRowPointsAt(@Param("key") String key);

    boolean existsByThumbKey(String thumbKey);

    boolean existsBySmallKey(String smallKey);

    boolean existsByContentSha256AndDeletedAtIsNotNull(String contentSha256);

    List<ProductImage> findByContributorId(UUID contributorId);

    long countByContributorId(UUID contributorId);

    long countByContributorIdAndCreatedAtGreaterThanEqual(UUID contributorId, LocalDateTime since);

    long countByContributorIdAndEan(UUID contributorId, String ean);

    List<ProductImage> findByConfirmedById(UUID confirmedById);

    @Query("""
            select i.contributorId as userId, count(i) as uploaded,
                   sum(case when i.deletedAt is not null then 1 else 0 end) as deleted
            from ProductImage i
            where i.contributorId is not null
            group by i.contributorId
            """)
    List<ContributorCount> countByContributor();

    interface ContributorCount {
        UUID getUserId();

        long getUploaded();

        long getDeleted();
    }

    @Query("""
            select i from ProductImage i, ProductImageSet s
            where s.ean in :eans and i.id = s.mainImageId and i.fullKey is not null
              and i.status in :visible
            """)
    List<ProductImage> findShownMainImages(@Param("eans") Collection<String> eans,
                                           @Param("visible") Collection<ImageStatus> visible);

    // Sorted by a subquery, as a join made Postgres read all 587,000 image sets to find a few photos (dev, 2026-12-27).
    @Query("""
            select i from ProductImage i
            where i.fullKey is null and i.status = :candidate
              and (i.renderRetryAt is null or i.renderRetryAt <= :now)
              and exists (select 1 from ProductImageSet s where s.ean = i.ean and s.mainImageId = i.id)
            order by (select s.storeListings from ProductImageSet s where s.ean = i.ean) desc
            """)
    List<ProductImage> findUnrenderedMains(@Param("candidate") ImageStatus candidate, @Param("now") LocalDateTime now,
                                           Pageable page);

    /** Shown photos rendered before the 1600 pixel full file existed, most widely sold first. */
    @Query("""
            select i from ProductImage i
            where i.fullKey is not null and i.fullWidth is null and i.status in :visible
              and (i.renderAttempts is null or i.renderAttempts < :maxAttempts)
              and (i.renderRetryAt is null or i.renderRetryAt <= :now)
              and exists (select 1 from ProductImageSet s where s.ean = i.ean)
            order by (select s.storeListings from ProductImageSet s where s.ean = i.ean) desc
            """)
    List<ProductImage> findRenderedBeforeCurrentFiles(@Param("visible") Collection<ImageStatus> visible,
                                                    @Param("maxAttempts") int maxAttempts,
                                                    @Param("now") LocalDateTime now, Pageable page);

    /** The same for a new Open Food Facts revision. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Transactional
    @Query("""
            update ProductImage i set i.offDatabase = :database, i.externalRev = :rev, i.status = :candidate,
                   i.hiddenReason = null, i.renderRetryAt = null, i.renderAttempts = null
            where i.id = :id and i.fullKey is null
              and (i.status = :candidate or (i.status = :hidden and i.hiddenReason = :skipped))
            """)
    int followRevision(@Param("id") UUID id, @Param("database") OffDatabase database, @Param("rev") String rev,
                       @Param("candidate") ImageStatus candidate, @Param("hidden") ImageStatus hidden,
                       @Param("skipped") HiddenReason skipped);

    /** Held to the end of the transaction, so an admin's change cannot slip between a job's check and its write. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from ProductImage i where i.id = :id")
    Optional<ProductImage> lockById(@Param("id") UUID id);

    /** Takes one database's photos out of both render queues until then; a longer wait stays. */
    @Modifying
    @Transactional
    @Query("update ProductImage i set i.renderRetryAt = :until where i.offDatabase = :database"
            + " and (i.renderRetryAt is null or i.renderRetryAt < :until)")
    void pauseDatabase(@Param("database") OffDatabase database, @Param("until") LocalDateTime until);

    @Modifying
    @Transactional
    @Query("update ProductImage i set i.renderRetryAt = :until where i.source = :source"
            + " and (i.renderRetryAt is null or i.renderRetryAt < :until)")
    void pauseSource(@Param("source") ImageSource source, @Param("until") LocalDateTime until);

    /** One conditional write, so an admin hiding the photo while an import runs is not overwritten. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Transactional
    @Query("""
            update ProductImage i set i.sourceUrl = :url, i.status = :candidate, i.hiddenReason = null,
                   i.renderRetryAt = null, i.renderAttempts = null
            where i.id = :id and i.fullKey is null
              and (i.status = :candidate or (i.status = :hidden and i.hiddenReason = :skipped))
            """)
    int followSourceUrl(@Param("id") UUID id, @Param("url") String url, @Param("candidate") ImageStatus candidate,
                        @Param("hidden") ImageStatus hidden, @Param("skipped") HiddenReason skipped);
}
