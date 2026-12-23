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
class PriceAlertErasureTest extends FullStackTest {

    @Autowired PriceAlertRepository alerts;
    @Autowired WatchStateRepository states;
    @Autowired ApplicationEventPublisher events;

    @Test
    void deletingAnAccountRemovesItsAlertsAndNobodyElses() throws Exception {
        User leaving = newUser("leaving");
        User staying = newUser("staying");
        writeAlert(leaving.getId());
        writeAlert(staying.getId());

        events.publishEvent(new AccountErased(leaving.getId(), null));

        assertThat(alerts.findAll()).extracting(PriceAlert::getUserId)
                .contains(staying.getId()).doesNotContain(leaving.getId());
        assertThat(states.existsById(new WatchState.Key(leaving.getId(), "3850000000015"))).isFalse();
        assertThat(states.existsById(new WatchState.Key(staying.getId(), "3850000000015"))).isTrue();
        assertThat(alerts.findAll()).filteredOn(alert -> alert.getUserId().equals(staying.getId()))
                .singleElement().satisfies(alert -> assertThat(alert.getChains()).containsExactly("konzum", "spar"));
    }

    private static void writeAlert(UUID user) throws Exception {
        MigratedPostgres.Database.runAsWorker("""
                insert into app.watch_state (user_id, product_key, on_offer, settings_hash)
                values ('%1$s', '3850000000015', true, 'hash');
                insert into app.price_alert (user_id, product_key, product_name, chains, price_cents, lowest_cents,
                    usual_cents, declared_sale, price_date, created_at)
                values ('%1$s', '3850000000015', 'Mlijeko', '{konzum,spar}', 240, 230, 300, true, '2026-12-23', now());
                """.formatted(user));
    }
}
