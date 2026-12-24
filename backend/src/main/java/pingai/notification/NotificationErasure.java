package pingai.notification;

import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import pingai.user.AccountErased;

@Service
@RequiredArgsConstructor
class NotificationErasure {

    private final NotificationRepository notifications;
    private final WatchStateRepository states;

    /** The watches stay on the anonymised account, but nobody is left to alert. */
    @EventListener
    @Order(35)
    @Transactional
    public void onAccountErased(AccountErased erased) {
        // The price worker locks the states first too, so the two never wait for each other.
        states.deleteAllByUserId(erased.userId());
        notifications.deleteAllByUserId(erased.userId());
    }
}
