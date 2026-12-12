package pingai.shoppinglist.item;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.SQLRestriction;
import org.springframework.data.domain.Persistable;

import java.time.LocalDateTime;
import java.util.UUID;

import pingai.shared.Timestamps;
import pingai.shoppinglist.ShoppingList;

import java.math.BigDecimal;

/** Dynamic updates, so two field-level PATCHes racing on one item each write only their own columns. */
@Entity
@DynamicUpdate
@SQLRestriction("deleted_at is null")
@Table(name = "shopping_list_item")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ShoppingListItem implements Persistable<UUID> {

    // Kept as the device sent it, so an offline create and its replays land on one row; old apps get a random one.
    @Id
    @Builder.Default
    private UUID id = UUID.randomUUID();

    // Insert-only while new, so a create racing another on the same id fails rather than merging over that row.
    @Transient
    @Builder.Default
    private boolean isNew = true;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "shopping_list_id", nullable = false)
    private ShoppingList shoppingList;

    // Null for a plain item typed by the user that no store in the catalog sells.
    @Column(name = "ean")
    private String ean;

    @Column(name = "brand")
    private String brand;

    @NotBlank(message = "{validation.productName.required}")
    @Column(name = "name", nullable = false)
    private String name;

    @Column(name = "quantity")
    private String quantity;

    @Column(name = "unit")
    private String unit;

    @Column(nullable = false)
    @Builder.Default
    private Integer amount = 1;

    @Column(name = "is_checked", nullable = false)
    @Builder.Default
    private Boolean isChecked = false;

    @Column(name = "chain_code")
    private String chainCode;

    @Column(name = "avg_price", precision = 10, scale = 4)  // Allows up to 4 decimal places
    private BigDecimal avgPrice;

    @Column(name = "store_price", precision = 10, scale = 4)
    private BigDecimal storePrice;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "updated_by_user_id")
    private UUID updatedByUserId;

    @Column(name = "deleted_at")
    private LocalDateTime deletedAt;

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
