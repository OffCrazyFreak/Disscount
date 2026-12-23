package pingai.notification;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.Getter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/** A watched product that became cheaper than usual on a day; the price worker writes it (docs/WATCHLIST.md). */
@Entity
@Table(name = "price_alert", uniqueConstraints = @UniqueConstraint(name = "uq_price_alert_user_product_day",
        columnNames = {"user_id", "product_key", "price_date"}))
@Getter
class PriceAlert {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "product_key", nullable = false)
    private String productKey;

    @Column(name = "product_name", nullable = false, columnDefinition = "TEXT")
    private String productName;

    @Column(name = "size_amount", precision = 14, scale = 6)
    private BigDecimal sizeAmount;

    @Column(name = "size_unit", length = 8)
    private String sizeUnit;

    /** Cheapest first. */
    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "chains", nullable = false, length = 50)
    private List<String> chains;

    @Column(name = "price_cents", nullable = false)
    private int priceCents;

    @Column(name = "lowest_cents", nullable = false)
    private int lowestCents;

    @Column(name = "usual_cents", nullable = false)
    private int usualCents;

    @Column(name = "declared_sale", nullable = false)
    private boolean declaredSale;

    @Column(name = "price_date", nullable = false)
    private LocalDate priceDate;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "seen_at")
    private LocalDateTime seenAt;
}
