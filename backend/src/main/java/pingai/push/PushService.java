package pingai.push;

import java.util.List;
import java.util.UUID;

import lombok.RequiredArgsConstructor;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import pingai.push.NotificationChoice.ChoiceChannel;
import pingai.push.NotificationChoice.ChoiceSource;
import pingai.user.ActiveUsers;

/** Turns push on and off for the browser of the caller's session; the price worker does the sending (docs/PUSH.md). */
@Service
@EnableConfigurationProperties(PushProperties.class)
@RequiredArgsConstructor
class PushService {

    static final int MAX_DEVICES = 10;

    private final PushProperties properties;
    private final ActiveUsers activeUsers;
    private final PushSubscriptionRepository devices;
    private final AlertSettingsRepository settings;
    private final NotificationChoiceRepository choices;
    private final PushMessageRepository messages;

    @Transactional(readOnly = true)
    public PushDto pushOf(UUID userId, UUID sessionId) {
        AlertSettings chosen = settings.of(userId);

        return new PushDto(
                properties.publicKey(), chosen.getPushOn(),
                devices.existsByUserIdAndSessionId(userId, sessionId), chosen.getPushHour(),
                messages.findLastDeliveredDay(userId));
    }

    /** Without a fresh choice a browser is saved only while the account has push on, or it would undo "off". */
    @Transactional
    public void saveDevice(UUID userId, UUID sessionId, SubscriptionRequest request) {
        activeUsers.lockActive(userId);
        devices.deleteOfOthers(request.endpoint(), userId);

        if (request.choice() != null) {
            choose(userId, true, request.choice(), request.locale());
        } else if (!Boolean.TRUE.equals(settings.of(userId).getPushOn())) {
            return;
        }

        List<PushSubscription> known = devices.findByEndpointOrSessionId(request.endpoint(), sessionId);
        if (known.size() == 1 && known.getFirst().isSameAs(userId, sessionId, request)) {
            known.getFirst().seen();
            return;
        }

        // This browser under an older session, and this session's older address; flushed so the new row can take both.
        devices.deleteAll(known);
        devices.flush();
        devices.save(PushSubscription.of(userId, sessionId, request));

        devices.deleteAll(devices.findByUserIdOrderByCreatedAtDesc(userId).stream().skip(MAX_DEVICES).toList());
    }

    /** Off is off on every browser of the person. */
    @Transactional
    public void turnOff(UUID userId, TurnOffRequest request) {
        activeUsers.lockActive(userId);
        choose(userId, false, request.choice(), request.locale());
        devices.deleteAllByUserId(userId);
    }

    /** For signing out, which is no change of mind: the switch stays as it is. */
    @Transactional
    public void forgetDevice(UUID userId, UUID sessionId) {
        devices.deleteByUserIdAndSessionId(userId, sessionId);
    }

    @Transactional
    public void forgetOtherDevices(UUID userId, UUID sessionId) {
        devices.deleteOthers(userId, sessionId);
    }

    @Transactional
    public void setHour(UUID userId, int hour) {
        activeUsers.lockActive(userId);
        AlertSettings chosen = settings.of(userId);
        chosen.setPushHour(hour);
        settings.save(chosen);
    }

    /** Saying the same again, as a second browser does, is no new choice, so the record grows only with real ones. */
    private void choose(UUID userId, boolean isOn, ChoiceRequest choice, String locale) {
        AlertSettings chosen = settings.of(userId);
        if (Boolean.valueOf(isOn).equals(chosen.getPushOn())) return;

        chosen.setPushOn(isOn);
        settings.save(chosen);
        choices.save(NotificationChoice.of(
                userId, ChoiceChannel.PUSH, isOn, choice.textVersion(), ChoiceSource.valueOf(choice.source().name()), locale));
    }
}
