package pingai.push;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** What the browser hands out for this device, and the choice only when the person has just turned push on. */
record SubscriptionRequest(
        @NotNull @Size(max = 1024) @PushServiceAddress String endpoint,
        @NotNull @Pattern(regexp = "[A-Za-z0-9_-]{80,120}") String p256dh,
        @NotNull @Pattern(regexp = "[A-Za-z0-9_-]{16,40}") String auth,
        @NotNull @Pattern(regexp = "hr|en|it|sl|de") String locale,
        @Valid ChoiceRequest choice) {
}
