package pingai.shoppinglist;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.type.SqlTypes;
import org.springframework.data.domain.Persistable;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import pingai.shared.Timestamps;
import pingai.shoppinglist.item.ShoppingListItem;

/** Dynamic updates, so saving a title or a touch never writes back a link the owner's erasure switched off. */
@Entity
@DynamicUpdate
@SQLRestriction("deleted_at is null")
@Table(name = "shopping_list")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ShoppingList implements Persistable<UUID> {

    // Kept as the device sent it, so an offline create and its replays land on one row; old apps get a random one.
    @Id
    @Builder.Default
    private UUID id = UUID.randomUUID();

    // Insert-only while new, so a create racing another on the same id fails rather than merging over that row.
    @Transient
    @Builder.Default
    private boolean isNew = true;

    @Column(name = "owner_id", nullable = false)
    private UUID ownerId;

    @NotBlank(message = "{validation.title.required}")
    @Column(nullable = false)
    private String title;

    // Nullable as lists from before sharing hold null; read through resolvedLinkAccess().
    @Enumerated(EnumType.STRING)
    @Column(name = "link_access", length = 16)
    private LinkAccess linkAccess;

    // Aisle ids in walk order, one per list so everyone sharing it sees the same groups; null is the default order.
    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "aisle_order")
    private List<String> aisleOrder;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "deleted_at")
    private LocalDateTime deletedAt;

    @OneToMany(mappedBy = "shoppingList", cascade = CascadeType.ALL, fetch = FetchType.LAZY)
    @Builder.Default
    private List<ShoppingListItem> items = new ArrayList<>();

    /** Null link access means the list is not shared at all. */
    public ListAccess resolvedLinkAccess() {
        return linkAccess != null ? linkAccess.toListAccess() : ListAccess.NONE;
    }

    @PostLoad
    @PostPersist
    protected void markStored() {
        isNew = false;
    }

    @PrePersist
    protected void onCreate() {
        LocalDateTime now = Timestamps.nowUtc();
        createdAt = now;
        updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = Timestamps.nowUtc();
    }
}
