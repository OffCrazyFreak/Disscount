package pingai.push;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import lombok.Getter;

import java.time.LocalDateTime;
import java.util.UUID;

import pingai.shared.Timestamps;

/** That a person asked for push or the weekly email or turned it off, and which text was on screen; never changed afterwards. */
@Entity
@Table(name = "notification_choice", indexes = @Index(name = "idx_notification_choice_user", columnList = "user_id"))
@Getter
public class NotificationChoice {

    public enum ChoiceChannel { PUSH, EMAIL }

    public enum ChoiceSource { CARD, SETTINGS, WATCH_WINDOW, EMAIL_LINK, BOUNCE }

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Enumerated(EnumType.STRING)
    @Column(name = "channel", nullable = false)
    private ChoiceChannel channel;

    @Column(name = "turned_on", nullable = false)
    private boolean turnedOn;

    @Column(name = "occurred_at", nullable = false)
    private LocalDateTime occurredAt;

    @Column(name = "text_version", nullable = false, length = 20)
    private String textVersion;

    @Column(name = "locale", nullable = false, length = 5)
    private String locale;

    @Enumerated(EnumType.STRING)
    @Column(name = "source", nullable = false)
    private ChoiceSource source;

    public static NotificationChoice of(
            UUID userId, ChoiceChannel channel, boolean turnedOn, String textVersion, ChoiceSource source, String locale) {
        NotificationChoice choice = new NotificationChoice();
        choice.id = UUID.randomUUID();
        choice.userId = userId;
        choice.channel = channel;
        choice.turnedOn = turnedOn;
        choice.occurredAt = Timestamps.nowUtc();
        choice.textVersion = textVersion;
        choice.locale = locale;
        choice.source = source;
        return choice;
    }
}
