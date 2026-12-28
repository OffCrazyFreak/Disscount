package pingai.push.email;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import pingai.push.AlertSettings;
import pingai.push.AlertSettingsRepository;
import pingai.push.NotificationChoice;
import pingai.push.NotificationChoice.ChoiceChannel;
import pingai.push.NotificationChoice.ChoiceSource;
import pingai.push.NotificationChoiceRepository;
import pingai.user.ActiveUsers;

/** The weekly email's switch and day, which stand beside push's in the same row (docs/EMAIL.md). */
@Service
@RequiredArgsConstructor
class EmailSwitchService {

    private static final ZoneId ZAGREB = ZoneId.of("Europe/Zagreb");

    private final ActiveUsers activeUsers;
    private final AlertSettingsRepository settings;
    private final NotificationChoiceRepository choices;

    @Transactional(readOnly = true)
    public EmailDto emailOf(UUID userId) {
        AlertSettings chosen = settings.of(userId);

        return new EmailDto(chosen.getEmailOn(), chosen.getEmailDay());
    }

    @Transactional(readOnly = true)
    public boolean canSend(UUID userId) {
        activeUsers.requireActive(userId);
        return Boolean.TRUE.equals(settings.of(userId).getEmailOn());
    }

    @Transactional
    public void turn(UUID userId, EmailSwitchRequest request) {
        activeUsers.lockActive(userId);
        choose(userId, request.isOn(), request.choice().textVersion(),
                ChoiceSource.valueOf(request.choice().source().name()), request.locale());
    }

    /** Quiet about a deleted account, whose old emails still carry the link. */
    @Transactional
    public boolean turnByLink(UUID userId, EmailLinkRequest request) {
        if (!activeUsers.lockIfActive(userId)) return false;

        return choose(userId, request.isOn(), request.textVersion(),
                ChoiceSource.valueOf(request.reason().name()), request.locale());
    }

    @Transactional
    public void setDay(UUID userId, int day) {
        activeUsers.lockActive(userId);
        AlertSettings chosen = settings.of(userId);
        if (chosen.getEmailDay() == day) return;

        chosen.setEmailDay(day);
        chosen.setEmailSince(LocalDate.now(ZAGREB));
        settings.save(chosen);
    }

    /** Never chosen is as good as off, and only a real change is a choice worth recording. */
    private boolean choose(UUID userId, boolean isOn, String textVersion, ChoiceSource source, String locale) {
        AlertSettings chosen = settings.of(userId);
        if (isOn == Boolean.TRUE.equals(chosen.getEmailOn())) return false;

        chosen.setEmailOn(isOn);
        if (isOn) chosen.setEmailSince(LocalDate.now(ZAGREB));
        settings.save(chosen);
        choices.save(NotificationChoice.of(userId, ChoiceChannel.EMAIL, isOn, textVersion, source, locale));

        return true;
    }
}
