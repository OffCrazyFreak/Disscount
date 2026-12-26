package pingai.push;

import jakarta.annotation.Nullable;
import java.time.LocalDate;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.UUID;

interface PushMessageRepository extends JpaRepository<PushMessage, PushMessage.Key> {

    @Nullable
    @Query("SELECT max(m.id.localDate) FROM PushMessage m WHERE m.id.userId = :userId AND m.delivered > 0")
    LocalDate findLastDeliveredDay(@Param("userId") UUID userId);

    @Modifying
    @Query("DELETE FROM PushMessage e WHERE e.id.userId = :userId")
    void deleteAllByUserId(@Param("userId") UUID userId);
}
