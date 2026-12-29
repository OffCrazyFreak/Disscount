package pingai.push.email;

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

/** That a person's email of one week went out; the price worker writes it, and here it is only erased. */
@Entity
@Table(name = "email_message", indexes = @Index(name = "idx_email_message_user", columnList = "user_id"))
@Getter
class EmailMessage {

    @EmbeddedId
    private Key id;

    @Column(name = "claimed_at", nullable = false)
    private LocalDateTime claimedAt;

    record Key(@Column(name = "user_id", nullable = false) UUID userId,
               @Column(name = "week_start", nullable = false) LocalDate weekStart) implements Serializable {
    }
}
