package pingai.push;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import lombok.Getter;

import org.hibernate.annotations.DynamicUpdate;

import java.time.LocalDateTime;
import java.util.UUID;

import pingai.shared.Timestamps;

/** One browser that gets push notifications, tied to the session it was saved in (docs/PUSH.md). */
@Entity
@DynamicUpdate
@Table(name = "push_subscription", indexes = @Index(name = "idx_push_subscription_user", columnList = "user_id"))
@Getter
class PushSubscription {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    /** Null once the session expired from disuse. */
    @Column(name = "session_id", unique = true)
    private UUID sessionId;

    @Column(name = "session_expires_at")
    private LocalDateTime sessionExpiresAt;

    @Column(name = "endpoint", nullable = false, unique = true, length = 1024)
    private String endpoint;

    @Column(name = "p256dh", nullable = false, length = 120)
    private String p256dh;

    @Column(name = "auth", nullable = false, length = 40)
    private String auth;

    @Column(name = "locale", nullable = false, length = 5)
    private String locale;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "last_seen_at", nullable = false)
    private LocalDateTime lastSeenAt;

    @Column(name = "last_success_at")
    private LocalDateTime lastSuccessAt;

    @Column(name = "failures", nullable = false)
    private int failures;

    @Column(name = "failing_since")
    private LocalDateTime failingSince;

    static PushSubscription of(UUID userId, UUID sessionId, SubscriptionRequest request) {
        PushSubscription device = new PushSubscription();
        device.id = UUID.randomUUID();
        device.userId = userId;
        device.sessionId = sessionId;
        device.endpoint = request.endpoint();
        device.p256dh = request.p256dh();
        device.auth = request.auth();
        device.locale = request.locale();
        device.createdAt = Timestamps.nowUtc();
        device.lastSeenAt = device.createdAt;
        return device;
    }

    void seen() {
        lastSeenAt = Timestamps.nowUtc();
    }

    boolean isSameAs(UUID user, UUID session, SubscriptionRequest request) {
        return userId.equals(user) && session.equals(sessionId)
                && endpoint.equals(request.endpoint()) && p256dh.equals(request.p256dh())
                && auth.equals(request.auth()) && locale.equals(request.locale());
    }
}
