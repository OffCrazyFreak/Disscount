package pingai.notification;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The news the person was shown, so whatever arrives meanwhile stays new. */
record SeenRequest(@NotNull @Size(max = 500) List<@NotNull @Valid ShownNews> news) {

    /** A row becomes news again under the same id when the price falls further, so the id alone would mark that too. */
    record ShownNews(@NotNull UUID id, @NotNull LocalDateTime newsAt) {
    }
}
