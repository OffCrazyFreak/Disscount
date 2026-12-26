package pingai.shoppinglist;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

/** Every field may be left out and keeps its stored value, so a reorder or a reshare cannot undo another device's rename. */
public record ShoppingListPatchRequest(
        @Schema(nullable = true)
        // Any character above a space, the same test @NotBlank applies to the PUT's title.
        @Pattern(regexp = "[\\s\\S]*[^\\x00-\\x20][\\s\\S]*", message = "{validation.title.required}")
        @Size(max = 100, message = "{validation.title.tooLong}")
        String title,

        // Owner-only, as on the PUT.
        @Schema(nullable = true)
        LinkAccess linkAccess,

        // An empty list resets the order to the default.
        @Schema(nullable = true)
        @Size(max = 64, message = "{validation.aisleOrder.tooLong}")
        List<@NotNull(message = "{validation.aisleOrder.invalid}")
             @Pattern(regexp = "^[a-z0-9-]{1,40}$", message = "{validation.aisleOrder.invalid}") String> aisleOrder) {
}
