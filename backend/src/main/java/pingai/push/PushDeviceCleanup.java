package pingai.push;

import java.time.LocalDateTime;

import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import pingai.shared.Timestamps;

/**
 * Forgets the browsers whose session someone ended: a sign-out elsewhere, a revoked session, a new password. A session
 * that only expired from disuse keeps its browser, because push is what brings such a person back.
 */
@Component
@RequiredArgsConstructor
class PushDeviceCleanup {

    /** Owner, 2026-12-24. */
    static final int KEEP_UNSEEN_DAYS = 90;

    private static final Logger log = LoggerFactory.getLogger(PushDeviceCleanup.class);

    // Expired rows stay in auth.session for an hour (SessionRetentionJob), so this job sees each one before it goes.
    private static final String KEEP_EXPIRED = """
            update app.push_subscription p set session_id = null, session_expired_at = ?
            from auth.session s where s.id = p.session_id and s.expires_at <= ?
            """;

    // No foreign key, because Flyway makes this table and drizzle the sessions, so neither may need the other first.
    private static final String FORGET_ENDED = """
            delete from app.push_subscription p
            where p.session_id is not null and not exists (select 1 from auth.session s where s.id = p.session_id)
            """;

    // A new password ends every session, and an expired one leaves no row to show it.
    private static final String FORGET_AFTER_NEW_PASSWORD = """
            delete from app.push_subscription p using auth.account a
            where p.session_id is null and a.user_id = p.user_id and a.provider_id = 'credential'
              and a.updated_at > p.session_expired_at
            """;

    private static final String FORGET_UNSEEN = "delete from app.push_subscription where last_seen_at < ?";

    private final JdbcTemplate jdbc;

    @Scheduled(cron = "0 */5 * * * *", zone = "UTC")
    @Transactional
    public void run() {
        LocalDateTime now = Timestamps.nowUtc();
        jdbc.update(KEEP_EXPIRED, now, now);

        int forgotten = jdbc.update(FORGET_ENDED) + jdbc.update(FORGET_AFTER_NEW_PASSWORD)
                + jdbc.update(FORGET_UNSEEN, now.minusDays(KEEP_UNSEEN_DAYS));
        if (forgotten > 0) log.info("Forgot {} push devices", forgotten);
    }
}
