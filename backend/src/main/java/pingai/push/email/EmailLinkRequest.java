package pingai.push.email;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/** @param reason what turned it on or off; a bounce can only turn it off */
record EmailLinkRequest(
        @NotNull Boolean isOn,
        @NotNull LinkReason reason,
        @NotNull @Pattern(regexp = "\\d{4}-\\d{2}-\\d{2}") String textVersion,
        @NotNull @Pattern(regexp = "hr|en|it|sl|de") String locale) {

    enum LinkReason { EMAIL_LINK, BOUNCE }

    @AssertTrue
    boolean hasFittingReason() {
        return reason != LinkReason.BOUNCE || !Boolean.TRUE.equals(isOn);
    }
}
