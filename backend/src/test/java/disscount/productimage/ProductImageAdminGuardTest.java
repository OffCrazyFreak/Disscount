package disscount.productimage;

import java.util.UUID;

import disscount.support.FullStackTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.authorization.AuthorizationDeniedException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Photo moderation refuses a caller who is no admin even when called past the /api/admin/** URL rule. */
class ProductImageAdminGuardTest extends FullStackTest {

    static final String EAN = "8076800195057";

    @Autowired ProductImageAdminService admin;

    @Test
    void everyModerationMethodRefusesACallerWhoIsNoAdmin() {
        UUID consumer = newUser("consumer").getId();
        UUID imageId = UUID.randomUUID();

        assertThatThrownBy(() -> admin.queue(consumer, "todo", PageRequest.of(0, 10)))
                .isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> admin.product(consumer, EAN)).isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> admin.refreshFromOpenFoodFacts(consumer, EAN))
                .isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> admin.setMain(consumer, EAN, imageId)).isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> admin.setStatus(consumer, imageId, "VERIFIED"))
                .isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> admin.delete(consumer, imageId)).isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> admin.contributorCounts(consumer)).isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> admin.crop(consumer, imageId, 0, null)).isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> admin.reviewed(consumer, EAN)).isInstanceOf(AuthorizationDeniedException.class);
        assertThatThrownBy(() -> admin.original(consumer, imageId)).isInstanceOf(AuthorizationDeniedException.class);
    }

    @Test
    void anAdminPassesTheGuard() {
        UUID adminId = newAdmin().getId();

        assertThat(admin.product(adminId, EAN).ean()).isEqualTo(EAN);
    }
}
