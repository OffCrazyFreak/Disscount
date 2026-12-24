package pingai.push;

import java.util.UUID;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import pingai.push.NotificationChoice.ChoiceChannel;
import pingai.push.NotificationChoice.ChoiceSource;
import pingai.user.ActiveUsers;

/** The weekly email's switch, which stands beside push's in the same row (docs/EMAIL.md). */
@Service
@RequiredArgsConstructor
class EmailSwitchService {

    private final ActiveUsers activeUsers;
    private final AlertSettingsRepository settings;
    private final NotificationChoiceRepository choices;

    /** Quiet about a deleted account, whose old emails still carry the link. */
    @Transactional
    public boolean turnByLink(UUID userId, EmailLinkRequest request) {
        if (!activeUsers.lockIfActive(userId)) return false;

        AlertSettings chosen = settings.of(userId);
        // Never chosen is as good as off, and only a real change is a choice worth recording.
        if (request.isOn() == Boolean.TRUE.equals(chosen.getEmailOn())) return false;

        chosen.setEmailOn(request.isOn());
        settings.save(chosen);
        choices.save(NotificationChoice.of(
                userId, ChoiceChannel.EMAIL, request.isOn(), request.textVersion(),
                ChoiceSource.valueOf(request.reason().name()), request.locale()));

        return true;
    }
}
