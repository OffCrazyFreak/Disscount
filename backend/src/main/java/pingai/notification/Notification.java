package pingai.notification;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import lombok.Getter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.UUID;

/** One message for the bell, push and email, open while it is true; the price worker writes the price drops (docs/WATCHLIST.md). */
@Entity
@Table(name = "notification", indexes = @Index(name = "idx_notification_user", columnList = "user_id"))
@Getter
class Notification {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Enumerated(EnumType.STRING)
    @Column(name = "kind", nullable = false)
    private NotificationKind kind;

    @Column(name = "subject", nullable = false)
    private String subject;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "data", nullable = false)
    private Map<String, Object> data;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    /** Null when it opened silently: it never counts as new and is never sent. */
    @Column(name = "news_at")
    private LocalDateTime newsAt;

    @Column(name = "seen_at")
    private LocalDateTime seenAt;

    @Column(name = "ended_at")
    private LocalDateTime endedAt;

    @Column(name = "pushed_on")
    private LocalDate pushedOn;
}
