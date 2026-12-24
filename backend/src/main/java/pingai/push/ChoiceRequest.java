package pingai.push;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/** Which text the person had on screen when they chose, and where. */
record ChoiceRequest(
        @NotNull @Pattern(regexp = "\\d{4}-\\d{2}-\\d{2}") String textVersion,
        @NotNull ScreenSource source) {

    /** Where a signed-in person can choose; the other sources are not theirs to name. */
    enum ScreenSource { CARD, SETTINGS, WATCH_WINDOW }
}
