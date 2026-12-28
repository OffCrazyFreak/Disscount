package pingai.productimage.render;

import java.time.LocalDateTime;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;

import pingai.shared.Timestamps;

/** A public photo file waiting to be deleted, written in the same transaction as the change that dropped it. */
@Entity
@Table(name = "product_image_cleanup")
@Getter
@NoArgsConstructor
class ProductImageCleanup {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "file_key", nullable = false, length = 512)
    private String fileKey;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    ProductImageCleanup(String fileKey) {
        this.fileKey = fileKey;
    }

    @PrePersist
    protected void onCreate() {
        createdAt = Timestamps.nowUtc();
    }
}
