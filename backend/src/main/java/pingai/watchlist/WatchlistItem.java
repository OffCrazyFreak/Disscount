package pingai.watchlist;

import pingai.shared.Timestamps;
import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import org.hibernate.annotations.SQLRestriction;
import org.springframework.data.domain.Persistable;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@SQLRestriction("deleted_at is null")
@Table(name = "watchlist_item")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
class WatchlistItem implements Persistable<UUID> {

    // Kept as the device sent it, so an offline create and its replays land on one row; old apps get a random one.
    @Id
    @Builder.Default
    private UUID id = UUID.randomUUID();

    // Insert-only while new, so a create racing another on the same id fails rather than merging over that row.
    @Transient
    @Builder.Default
    private boolean isNew = true;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @NotBlank(message = "{validation.productApiId.required}")
    @Column(name = "product_api_id", nullable = false)
    private String productApiId;

    @Enumerated(EnumType.STRING)
    @Column(name = "watch_type", nullable = false)
    private WatchType watchType;

    @Column(name = "threshold_value", nullable = false)
    private Double thresholdValue;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @Column(name = "deleted_at")
    private LocalDateTime deletedAt;

    @PostLoad
    @PostPersist
    protected void markStored() {
        isNew = false;
    }

    @PrePersist
    protected void onCreate() {
        createdAt = Timestamps.nowUtc();
        updatedAt = Timestamps.nowUtc();
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = Timestamps.nowUtc();
    }
}
