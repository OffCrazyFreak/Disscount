package pingai.push.email;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.UUID;

interface EmailMessageRepository extends JpaRepository<EmailMessage, EmailMessage.Key> {

    @Modifying
    @Query("DELETE FROM EmailMessage e WHERE e.id.userId = :userId")
    void deleteAllByUserId(@Param("userId") UUID userId);
}
