package pingai.push;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

record PushHourRequest(@NotNull @Min(8) @Max(21) Integer hour) {
}
