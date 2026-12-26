package pingai.user;

import pingai.shared.Timestamps;
import pingai.support.FullStackTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class UserProvisioningDefaultsTest extends FullStackTest {

    @Autowired UserProvisioning provisioning;

    @Test
    void newProfileStartsWithPushEmailAndNewsletterOff() {
        UUID id = UUID.randomUUID();

        provisioning.ensureActiveProfile(id, id + "@example.com", "Ana", null);

        User profile = users.findById(id).orElseThrow();
        assertThat(profile.getNewsletterEnabledAt()).isNull();
        assertThat(profile.getNotificationsPushEnabledAt()).isNull();
        assertThat(profile.getNotificationsEmailEnabledAt()).isNull();
        assertThat(profile.getFeedbackContactEnabledAt()).isNotNull();
    }

    // The account erasure token carries no email, and must not provision a profile it is about to erase.
    @Test
    void aTokenWithoutEmailNeitherCreatesNorRevivesAProfile() {
        UUID unknown = UUID.randomUUID();
        User deleted = newUser("deleted");
        deleted.setDeletedAt(Timestamps.nowUtc());
        users.save(deleted);

        provisioning.ensureActiveProfile(unknown, null, null, null);
        provisioning.ensureActiveProfile(deleted.getId(), null, null, null);

        assertThat(users.findById(unknown)).isEmpty();
        assertThat(users.findById(deleted.getId())).isEmpty();
    }
}
