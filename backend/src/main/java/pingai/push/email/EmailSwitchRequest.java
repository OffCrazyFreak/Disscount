package pingai.push.email;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import pingai.push.ChoiceRequest;

record EmailSwitchRequest(
        @NotNull Boolean isOn,
        @NotNull @Valid ChoiceRequest choice,
        @NotNull @Pattern(regexp = "hr|en|it|sl|de") String locale) {
}
