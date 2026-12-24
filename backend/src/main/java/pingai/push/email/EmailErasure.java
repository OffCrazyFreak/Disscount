package pingai.push.email;

import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import pingai.user.AccountErased;

/** The switch itself stands in push's settings row and goes with it (PushErasure). */
@Service
@RequiredArgsConstructor
class EmailErasure {

    private final EmailMessageRepository emails;

    @EventListener
    @Order(37)
    @Transactional
    public void onAccountErased(AccountErased erased) {
        emails.deleteAllByUserId(erased.userId());
    }
}
