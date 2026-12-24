package pingai.notification;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import pingai.digitalcard.DigitalCardChanged;
import pingai.shared.Timestamps;
import pingai.user.ActiveUsers;

/** Keeps one open notification per saved card that ends within a week (docs/WATCHLIST.md section 7). */
@Service
@RequiredArgsConstructor
class CardExpiryNotices {

    /** Owner, 2026-12-24: a warning 7 days ahead, once. */
    static final int WARNING_DAYS = 7;

    /** A card is good until the end of its day in Croatia, whatever the server's clock is set to. */
    static final ZoneId ZAGREB = ZoneId.of("Europe/Zagreb");

    /** The privacy policy's promise; the price worker clears old rows too, but it does not run everywhere. */
    private static final int KEEP_ENDED_DAYS = 90;

    private static final String CARDS = """
            select id, card_name, card_type, chain_code, store_name, expires_on, archived_at is not null as archived
            from app.wallet_card where user_id = ? and deleted_at is null
            """;

    private static final String USERS_TO_CHECK = """
            select c.user_id from app.wallet_card c join app.app_user u on u.id = c.user_id
            where c.deleted_at is null and c.archived_at is null and c.expires_on between ? and ? and u.deleted_at is null
            union
            select n.user_id from app.notification n join app.app_user u on u.id = n.user_id
            where n.kind = 'CARD_EXPIRY' and n.ended_at is null and u.deleted_at is null
            """;

    private final NotificationRepository notifications;
    private final ActiveUsers activeUsers;
    private final JdbcTemplate jdbc;

    /** Silent for the changed card, which the person has in front of them; any other that is due is still news. */
    @EventListener
    @Transactional
    public void onCardChanged(DigitalCardChanged changed) {
        refresh(changed.userId(), changed.cardId());
    }

    /** Takes the lock every card write takes, so a card changed meanwhile is read before or after, never in between. */
    @Transactional
    public void announce(UUID userId) {
        if (activeUsers.lockIfActive(userId)) refresh(userId, null);
    }

    List<UUID> usersToCheck() {
        LocalDate today = LocalDate.now(ZAGREB);
        return jdbc.queryForList(USERS_TO_CHECK, UUID.class, today, today.plusDays(WARNING_DAYS));
    }

    @Transactional
    public int deleteLongEnded() {
        return jdbc.update(
                "delete from app.notification where kind = 'CARD_EXPIRY' and ended_at < ?",
                Timestamps.nowUtc().minusDays(KEEP_ENDED_DAYS));
    }

    private void refresh(UUID userId, UUID changedCard) {
        List<SavedCard> cards = cardsOf(userId);
        LocalDate today = LocalDate.now(ZAGREB);
        Map<String, SavedCard> ending = cards.stream()
                .filter(card -> card.endsWithinAWeekOf(today))
                .collect(Collectors.toMap(SavedCard::subject, Function.identity(), (one, same) -> one, LinkedHashMap::new));

        for (Notification notice : notifications.findByUserIdAndKind(userId, NotificationKind.CARD_EXPIRY)) {
            SavedCard card = ending.remove(notice.getSubject());

            if (card != null) {
                notice.keepOpen(card.data(), Timestamps.nowUtc());
            } else if (cards.stream().anyMatch(saved -> notice.getSubject().startsWith(saved.id().toString()))) {
                notice.end(Timestamps.nowUtc());
            } else {
                // The row holds the card's name, which must not outlive the card.
                notifications.delete(notice);
            }
        }

        for (SavedCard card : ending.values()) {
            notifications.save(Notification.opened(
                    userId, NotificationKind.CARD_EXPIRY, card.subject(), card.data(), Timestamps.nowUtc(),
                    !card.id().equals(changedCard)));
        }
    }

    private List<SavedCard> cardsOf(UUID userId) {
        return jdbc.query(CARDS, (row, index) -> new SavedCard(
                row.getObject("id", UUID.class), row.getString("card_name"), row.getString("card_type"),
                row.getString("chain_code"), row.getString("store_name"),
                row.getObject("expires_on", LocalDate.class), row.getBoolean("archived")), userId);
    }

    private record SavedCard(
            UUID id, String cardName, String cardType, String chainCode, String storeName, LocalDate expiresOn, boolean archived) {

        boolean endsWithinAWeekOf(LocalDate today) {
            return !archived && expiresOn != null
                    && !expiresOn.isBefore(today) && !expiresOn.isAfter(today.plusDays(WARNING_DAYS));
        }

        /** With the date, so a new date is a new message. */
        String subject() {
            return id + ":" + expiresOn;
        }

        Map<String, Object> data() {
            Map<String, Object> data = new LinkedHashMap<>();
            data.put("cardId", id.toString());
            data.put("cardName", cardName);
            data.put("cardType", cardType);
            data.put("chainCode", chainCode);
            data.put("storeName", storeName);
            data.put("expiresOn", expiresOn.toString());
            return data;
        }
    }
}
