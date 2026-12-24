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

/** A session that only expired from disuse keeps its browser, because push is what brings such a person back. */
@Component
@RequiredArgsConstructor
class PushDeviceCleanup {

    /** Owner, 2026-12-24. */
    static final int KEEP_UNSEEN_DAYS = 90;

    private static final Logger log = LoggerFactory.getLogger(PushDeviceCleanup.class);

    // Better Auth deletes an expired session as soon as its browser returns, so its end is noted while it still runs.
    private static final String NOTE_SESSION_END = """
            update app.push_subscription p set session_expires_at = s.expires_at
            from auth.session s where s.id = p.session_id and p.session_expires_at is distinct from s.expires_at
            """;

    // A session missing right after its end may have been signed out just before, so only a longer gone one is kept.
    private static final String KEEP_EXPIRED = """
            update app.push_subscription p set session_id = null
            where p.session_id is not null and p.session_expires_at <= ?
              and (p.session_expires_at <= ? or exists (select 1 from auth.session s where s.id = p.session_id))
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
              and a.updated_at > p.session_expires_at
            """;

    private static final String FORGET_UNSEEN = "delete from app.push_subscription where last_seen_at < ?";

    private final JdbcTemplate jdbc;

    @Scheduled(cron = "0 */5 * * * *", zone = "UTC")
    @Transactional
    public void run() {
        LocalDateTime now = Timestamps.nowUtc();
        jdbc.update(NOTE_SESSION_END);
        jdbc.update(KEEP_EXPIRED, now, now.minusMinutes(10));

        int forgotten = jdbc.update(FORGET_ENDED) + jdbc.update(FORGET_AFTER_NEW_PASSWORD)
                + jdbc.update(FORGET_UNSEEN, now.minusDays(KEEP_UNSEEN_DAYS));
        if (forgotten > 0) log.info("Forgot {} push devices", forgotten);
    }
}
