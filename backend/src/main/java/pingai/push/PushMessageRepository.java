package pingai.push;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.UUID;

interface PushMessageRepository extends JpaRepository<PushMessage, PushMessage.Key> {

    @Modifying
    @Query("DELETE FROM PushMessage e WHERE e.id.userId = :userId")
    void deleteAllByUserId(@Param("userId") UUID userId);
}
