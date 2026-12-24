package pingai.push;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.util.UUID;

/** One push switch and hour for the whole account; each browser still has to allow it (owner, 2026-12-24). */
@Entity
@Table(name = "alert_settings")
@Getter
@Setter
class AlertSettings {

    /** Owner, 2026-12-11. */
    static final int DEFAULT_PUSH_HOUR = 12;

    @Id
    @Column(name = "user_id")
    private UUID userId;

    /** Null until the person chose, so the app knows whom to ask. */
    @Column(name = "push_on")
    private Boolean pushOn;

    @Column(name = "push_hour", nullable = false)
    private int pushHour = DEFAULT_PUSH_HOUR;

    static AlertSettings notChosen(UUID userId) {
        AlertSettings settings = new AlertSettings();
        settings.userId = userId;
        return settings;
    }
}
