package disscount.security;

import java.util.UUID;

import disscount.user.ActiveUsers;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Named in the admin services' @PreAuthorize as a second layer behind the /api/admin/** URL rule, so an admin
 * method reached some other way still needs a live ADMIN caller. A false is a 403, which is what the URL rule answers.
 */
@Component("adminGuard")
@RequiredArgsConstructor
class AdminGuard {

    private final ActiveUsers activeUsers;

    public boolean isAdmin(UUID callerId) {
        return callerId != null && activeUsers.isActiveAdmin(callerId);
    }
}
