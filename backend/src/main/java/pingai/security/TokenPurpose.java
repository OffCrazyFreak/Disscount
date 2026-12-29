package pingai.security;

import org.springframework.security.oauth2.jwt.Jwt;

/** These share the session tokens' signing keys, so each is accepted only for its purpose (RFC 8725, 3.12). */
final class TokenPurpose {

    // Shared with frontend/src/lib/auth/erase-backend-account.ts, which signs the token.
    static final String CLAIM = "purpose";
    static final String ACCOUNT_ERASURE = "account-erasure";
    // Shared with frontend/src/lib/weekly-email/switch-by-link.ts.
    static final String EMAIL_LINK = "email-link";

    private TokenPurpose() {
    }

    static boolean isPurposeScoped(Jwt jwt) {
        return jwt.hasClaim(CLAIM);
    }

    static boolean is(String purpose, Jwt jwt) {
        return purpose.equals(jwt.getClaimAsString(CLAIM));
    }
}
