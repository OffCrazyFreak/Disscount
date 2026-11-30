package disscount.user;

import disscount.shared.Timestamps;
import disscount.support.FullStackTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class UserServiceNewProfileDefaultsTest extends FullStackTest {

    @Autowired UserService userService;

    @Test
    void newProfileStartsWithTheNewsletterOffAndTheOtherSwitchesOn() {
        UUID id = UUID.randomUUID();

        userService.ensureActiveProfile(id, id + "@example.com", "Ana", null);

        User profile = users.findById(id).orElseThrow();
        assertThat(profile.getNewsletterEnabledAt()).isNull();
        assertThat(profile.getNotificationsPushEnabledAt()).isNotNull();
        assertThat(profile.getNotificationsEmailEnabledAt()).isNotNull();
        assertThat(profile.getFeedbackContactEnabledAt()).isNotNull();
    }

    // The account erasure token carries no email, and must not provision a profile it is about to erase.
    @Test
    void aTokenWithoutEmailNeitherCreatesNorRevivesAProfile() {
        UUID unknown = UUID.randomUUID();
        User deleted = newUser("deleted");
        deleted.setDeletedAt(Timestamps.nowUtc());
        users.save(deleted);

        userService.ensureActiveProfile(unknown, null, null, null);
        userService.ensureActiveProfile(deleted.getId(), null, null, null);

        assertThat(users.findById(unknown)).isEmpty();
        assertThat(users.findById(deleted.getId())).isEmpty();
    }
}
