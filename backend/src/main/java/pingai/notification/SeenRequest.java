package pingai.notification;

import java.util.List;
import java.util.UUID;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The rows the person was shown, so one that arrives meanwhile stays new. */
record SeenRequest(@NotNull @Size(max = 500) List<@NotNull UUID> ids) {
}
