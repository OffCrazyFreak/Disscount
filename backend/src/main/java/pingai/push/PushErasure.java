package pingai.push;

import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import pingai.user.AccountErased;

@Service
@RequiredArgsConstructor
class PushErasure {

    private final PushSubscriptionRepository devices;
    private final PushMessageRepository messages;
    private final EmailMessageRepository emails;
    private final AlertSettingsRepository settings;
    private final NotificationChoiceRepository choices;

    @EventListener
    @Order(36)
    @Transactional
    public void onAccountErased(AccountErased erased) {
        devices.deleteAllByUserId(erased.userId());
        messages.deleteAllByUserId(erased.userId());
        emails.deleteAllByUserId(erased.userId());
        settings.deleteById(erased.userId());
        choices.deleteAllByUserId(erased.userId());
    }
}
