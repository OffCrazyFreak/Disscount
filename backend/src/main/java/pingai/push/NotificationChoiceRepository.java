package pingai.push;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.UUID;

public interface NotificationChoiceRepository extends JpaRepository<NotificationChoice, UUID> {

    @Modifying
    @Query("DELETE FROM NotificationChoice e WHERE e.userId = :userId")
    void deleteAllByUserId(@Param("userId") UUID userId);
}
