package pingai.notification;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;

import java.io.Serializable;
import java.time.LocalDate;
import java.util.UUID;

/** What a watched product costs today against its usual price; the price worker writes it (docs/WATCHLIST.md). */
@Entity
@Table(name = "watch_state")
@Getter
class WatchState {

    @EmbeddedId
    private Key id;

    @Column(name = "best_cents")
    private Integer bestCents;

    @Column(name = "best_chain", length = 50)
    private String bestChain;

    @Column(name = "lowest_cents")
    private Integer lowestCents;

    @Column(name = "usual_cents")
    private Integer usualCents;

    @Column(name = "on_offer", nullable = false)
    private boolean onOffer;

    @Column(name = "last_alert_cents")
    private Integer lastAlertCents;

    @Column(name = "last_alert_on")
    private LocalDate lastAlertOn;

    @Column(name = "settings_hash", nullable = false, length = 64)
    private String settingsHash;

    record Key(@Column(name = "user_id", nullable = false) UUID userId,
               @Column(name = "product_key", nullable = false) String productKey) implements Serializable {
    }
}
