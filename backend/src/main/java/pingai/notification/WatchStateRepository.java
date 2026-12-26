package pingai.notification;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.UUID;

interface WatchStateRepository extends JpaRepository<WatchState, WatchState.Key> {

    @Modifying
    @Query("DELETE FROM WatchState s WHERE s.id.userId = :userId")
    void deleteAllByUserId(@Param("userId") UUID userId);
}
