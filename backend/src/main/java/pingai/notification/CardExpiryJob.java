package pingai.notification;

import java.util.List;
import java.util.UUID;

import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Hourly though the day changes once: a run changes only what differs, so a missed one repairs itself. */
@Component
@RequiredArgsConstructor
class CardExpiryJob {

    private static final Logger log = LoggerFactory.getLogger(CardExpiryJob.class);

    private final CardExpiryNotices notices;

    @Scheduled(cron = "0 5 * * * *", zone = "UTC")
    public void announceEndingCards() {
        List<UUID> users = notices.usersToCheck();
        int failed = 0;

        for (UUID user : users) {
            try {
                notices.announce(user);
            } catch (RuntimeException failure) {
                // A problem with one account must not keep the others from their warning.
                failed++;
                log.warn("Could not check the ending cards of one account", failure);
            }
        }

        int deleted = notices.deleteLongEnded();
        log.info("Checked ending cards of {} accounts, {} failed; deleted {} old messages", users.size(), failed, deleted);
    }
}
