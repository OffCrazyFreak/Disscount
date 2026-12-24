package pingai.notification;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;

import pingai.support.FullStackTest;
import pingai.support.MigratedPostgres;
import pingai.user.AccountErased;
import pingai.user.User;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** The rows are written with the price worker's login, as in production, and read back through the entities. */
@MigratedPostgres
class NotificationErasureTest extends FullStackTest {

    @Autowired NotificationRepository notifications;
    @Autowired WatchStateRepository states;
    @Autowired ApplicationEventPublisher events;

    @Test
    void deletingAnAccountRemovesItsNotificationsAndNobodyElses() throws Exception {
        User leaving = newUser("leaving");
        User staying = newUser("staying");
        writeOffer(leaving.getId());
        writeOffer(staying.getId());

        events.publishEvent(new AccountErased(leaving.getId(), null));

        assertThat(notifications.findAll()).extracting(Notification::getUserId)
                .contains(staying.getId()).doesNotContain(leaving.getId());
        assertThat(states.existsById(new WatchState.Key(leaving.getId(), "3850000000015"))).isFalse();
        assertThat(states.existsById(new WatchState.Key(staying.getId(), "3850000000015"))).isTrue();
        assertThat(notifications.findAll()).filteredOn(row -> row.getUserId().equals(staying.getId()))
                .singleElement().satisfies(row -> assertThat(row.getData()).containsEntry("name", "Mlijeko"));
    }

    private static void writeOffer(UUID user) throws Exception {
        MigratedPostgres.Database.runAsWorker("""
                insert into app.watch_state (user_id, product_key, on_offer, settings_hash)
                values ('%1$s', '3850000000015', true, 'hash');
                insert into app.notification (user_id, kind, subject, data, created_at)
                values ('%1$s', 'PRICE_DROP', '3850000000015', '{"name": "Mlijeko"}', now());
                """.formatted(user));
    }
}
