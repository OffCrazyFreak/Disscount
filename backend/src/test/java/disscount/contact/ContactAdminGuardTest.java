package disscount.contact;

import java.util.UUID;

import disscount.support.FullStackTest;
import disscount.user.User;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authorization.AuthorizationDeniedException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The contact inbox methods refuse a caller who is no admin even when called past the /api/admin/** URL rule. */
class ContactAdminGuardTest extends FullStackTest {

    @Autowired ContactMessageService messages;

    @Test
    void everyInboxMethodRefusesACallerWhoIsNoAdmin() {
        UUID consumer = newUser("consumer").getId();
        UUID id = UUID.randomUUID();

        assertThatThrownBy(() -> messages.list(false, consumer)).isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> messages.getById(id, consumer)).isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> messages.markRead(id, consumer)).isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> messages.markUnread(id, consumer)).isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> messages.softDelete(id, consumer)).isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> messages.restore(id, consumer)).isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> messages.list(false, null)).isInstanceOf(AuthorizationDeniedException.class);
    }

    @Test
    void anAdminPassesTheGuard() {
        User admin = newAdmin();

        assertThat(messages.list(false, admin.getId())).isNotNull();
    }
}
