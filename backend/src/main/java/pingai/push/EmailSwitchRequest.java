package pingai.push;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

record EmailSwitchRequest(
        @NotNull Boolean isOn,
        @NotNull @Valid ChoiceRequest choice,
        @NotNull @Pattern(regexp = "hr|en|it|sl|de") String locale) {
}
