package pingai.notification;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.UUID;

interface PriceAlertRepository extends JpaRepository<PriceAlert, UUID> {

    @Modifying
    @Query("DELETE FROM PriceAlert a WHERE a.userId = :userId")
    void deleteAllByUserId(@Param("userId") UUID userId);
}
