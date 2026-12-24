package pingai.push;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

interface PushSubscriptionRepository extends JpaRepository<PushSubscription, UUID> {

    List<PushSubscription> findByEndpointOrSessionId(String endpoint, UUID sessionId);

    List<PushSubscription> findByUserIdOrderByCreatedAtDesc(UUID userId);

    boolean existsByUserIdAndSessionId(UUID userId, UUID sessionId);

    int deleteByUserIdAndSessionId(UUID userId, UUID sessionId);

    /** Whoever used this browser before the person who uses it now. */
    @Modifying
    @Query("DELETE FROM PushSubscription d WHERE d.endpoint = :endpoint AND d.userId <> :userId")
    void deleteOfOthers(@Param("endpoint") String endpoint, @Param("userId") UUID userId);

    /** Every browser of the person but the one they are using. */
    @Modifying
    @Query("DELETE FROM PushSubscription d WHERE d.userId = :userId AND (d.sessionId IS NULL OR d.sessionId <> :sessionId)")
    void deleteOthers(@Param("userId") UUID userId, @Param("sessionId") UUID sessionId);

    @Modifying
    @Query("DELETE FROM PushSubscription e WHERE e.userId = :userId")
    void deleteAllByUserId(@Param("userId") UUID userId);
}
