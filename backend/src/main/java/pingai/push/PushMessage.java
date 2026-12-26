package pingai.push;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import lombok.Getter;

import java.io.Serializable;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.UUID;

/** That a person's push of one day went out; the price worker writes it, and here it is only erased. */
@Entity
@Table(name = "push_message", indexes = @Index(name = "idx_push_message_user", columnList = "user_id"))
@Getter
class PushMessage {

    @EmbeddedId
    private Key id;

    @Column(name = "claimed_at", nullable = false)
    private LocalDateTime claimedAt;

    @Column(name = "delivered", nullable = false)
    private int delivered;

    @Column(name = "failed", nullable = false)
    private int failed;

    record Key(@Column(name = "user_id", nullable = false) UUID userId,
               @Column(name = "local_date", nullable = false) LocalDate localDate) implements Serializable {
    }
}
