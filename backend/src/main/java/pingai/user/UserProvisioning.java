package pingai.user;

import java.net.URI;
import java.net.URISyntaxException;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;

import pingai.shared.Timestamps;
import pingai.user.erasure.ErasureLedgerRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

/** Without a transaction on purpose: the insert needs its own, and holding two connections let ten logins stall the pool. */
@Service
@RequiredArgsConstructor
public class UserProvisioning {

    // Coarse enough that a browsing session costs one extra write, fine enough for daily buckets.
    private static final Duration ACTIVITY_STAMP_INTERVAL = Duration.ofMinutes(5);

    // The sign-in picture is shown as an img src, so anything but a plain https URL of sane length is dropped.
    static final int MAX_SIGN_IN_IMAGE_LENGTH = 2048;

    private final UserRepository userRepository;
    private final UserProfileCreator profileCreator;
    private final ErasureLedgerRepository erasureLedger;

    /** A deleted account is never revived: the login outlived a failed deletion, so the browser can finish it. */
    public void ensureActiveProfile(UUID id, String email, String name, String image) {
        if (email == null) return;

        // A live profile was never erased, so the ledger stays off the hot path.
        Optional<User> existing = userRepository.findById(id);
        if (existing.isEmpty() && erasureLedger.existsById(id)) {
            throw new AccountErasedException();
        }

        if (existing.isPresent()) {
            // Email lives in better-auth's `user` table; image is unsynced, so a cleared avatar stays cleared.
            if (isActivityStampStale(existing.get().getLastActiveAt())) {
                userRepository.stampActivity(id, Timestamps.nowUtc());
            }

            return;
        }

        // First user becomes admin; deleted profiles and ledger rows count too, so a database that ever had users never re-triggers this.
        AccountType accountType = userRepository.countIncludingDeleted() + erasureLedger.count() == 0
                ? AccountType.ADMIN
                : AccountType.CONSUMER;
        String username = seedUsername(name, email);
        // Push, email and newsletter stay null: a switch turned on for someone is not consent (GDPR Recital 32, ZEK Art. 50).
        LocalDateTime now = Timestamps.nowUtc();
        User.UserBuilder profile = User.builder()
                .id(id)
                .image(signInImage(image))
                .accountType(accountType)
                .feedbackContactEnabledAt(now)
                .lastActiveAt(now);

        try {
            profileCreator.create(profile.username(username).build());
        } catch (DataIntegrityViolationException collision) {
            // A concurrent first login or two accounts seeding a name; the insert has its own transaction: retry.
            if (userRepository.existsById(id)) return;

            createNameless(profile, id);
        }
    }

    /** Nameless rather than fail: the settings form asks for one immediately. */
    private void createNameless(User.UserBuilder profile, UUID id) {
        try {
            profileCreator.create(profile.username(null).build());
        } catch (DataIntegrityViolationException collision) {
            if (userRepository.existsById(id)) return;

            // A 410 makes the browser finish the deletion, so only a deleted profile still missing its tombstone earns it.
            if (userRepository.isDeletedProfile(id)) throw new AccountErasedException();
            throw collision;
        }
    }

    private boolean isActivityStampStale(LocalDateTime lastActiveAt) {
        return lastActiveAt == null
                || lastActiveAt.isBefore(Timestamps.nowUtc().minus(ACTIVITY_STAMP_INTERVAL));
    }

    /**
     * Suffixes on a collision as nobody is present to choose on first login; the user-facing edit refuses instead.
     * The token's name claim is whatever the sign-in provider or the user's better-auth profile holds, so it gets the
     * settings form's rule and falls back to the email's local part, then to no name.
     */
    private String seedUsername(String name, String email) {
        String base = Stream.of(name, email.split("@")[0])
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(UserProvisioning::isValidUsername)
                .findFirst()
                .orElse(null);

        if (base == null) {
            return null;
        }

        if (!userRepository.existsByUsername(base)) {
            return base;
        }

        // Bounded: past the cap a null name beats a slow loop, and the form will ask.
        for (int suffix = 1; suffix <= 100; suffix++) {
            String candidate = base + suffix;
            if (isValidUsername(candidate) && !userRepository.existsByUsername(candidate)) {
                return candidate;
            }
        }

        return null;
    }

    private static boolean isValidUsername(String username) {
        return username.length() >= UserRequest.USERNAME_MIN_LENGTH && username.length() <= UserRequest.USERNAME_MAX_LENGTH;
    }

    private static String signInImage(String image) {
        if (image == null || image.length() > MAX_SIGN_IN_IMAGE_LENGTH) {
            return null;
        }

        try {
            URI uri = new URI(image);
            return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null
                    ? image
                    : null;
        } catch (URISyntaxException e) {
            return null;
        }
    }
}
