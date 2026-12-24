package pingai.push;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDate;
import java.util.UUID;

/** One push switch and hour for the whole account, where each browser still has to allow it (owner, 2026-12-24), and the weekly email's. */
@Entity
@Table(name = "alert_settings")
@Getter
@Setter
public class AlertSettings {

    /** Owner, 2026-12-11. */
    static final int DEFAULT_PUSH_HOUR = 12;

    /** Saturday (owner, 2026-12-23). */
    static final int DEFAULT_EMAIL_DAY = 6;

    @Id
    @Column(name = "user_id")
    private UUID userId;

    /** Null until the person chose, so the app knows whom to ask. */
    @Column(name = "push_on")
    private Boolean pushOn;

    @Column(name = "push_hour", nullable = false)
    private int pushHour = DEFAULT_PUSH_HOUR;

    @Column(name = "email_on")
    private Boolean emailOn;

    /** 1 is Monday, 7 is Sunday. */
    @Column(name = "email_day", nullable = false)
    private int emailDay = DEFAULT_EMAIL_DAY;

    /** The day it was turned on, or the day was changed; an earlier day of that week gets no email. */
    @Column(name = "email_since")
    private LocalDate emailSince;

    static AlertSettings notChosen(UUID userId) {
        AlertSettings settings = new AlertSettings();
        settings.userId = userId;
        return settings;
    }
}
