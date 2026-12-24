package pingai.push.email;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

record EmailDayRequest(@NotNull @Min(1) @Max(7) Integer day) {
}
