package pingai.push;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/** @param reason what turned it on or off; a bounce can only turn it off */
record EmailLinkRequest(
        @NotNull Boolean isOn,
        @NotNull Reason reason,
        @NotNull @Pattern(regexp = "\\d{4}-\\d{2}-\\d{2}") String textVersion,
        @NotNull @Pattern(regexp = "hr|en|it|sl|de") String locale) {

    enum Reason { EMAIL_LINK, BOUNCE }

    @AssertTrue
    boolean hasFittingReason() {
        return reason != Reason.BOUNCE || !Boolean.TRUE.equals(isOn);
    }
}
