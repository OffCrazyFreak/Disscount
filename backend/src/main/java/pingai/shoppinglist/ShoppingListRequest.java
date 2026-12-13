package pingai.shoppinglist;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

public record ShoppingListRequest(
        @NotBlank(message = "{validation.title.required}")
        @Size(max = 100, message = "{validation.title.tooLong}")
        String title,

        // Owner-only; honoured on create so a copy can be born shared, as a create's caller is the new list's owner.
        @Schema(nullable = true)
        LinkAccess linkAccess,

        // Null leaves the order as it is and an empty list resets it, so older apps that never send it change nothing.
        @Schema(nullable = true)
        @Size(max = 64, message = "{validation.aisleOrder.tooLong}")
        List<@NotNull(message = "{validation.aisleOrder.invalid}")
             @Pattern(regexp = "^[a-z0-9-]{1,40}$", message = "{validation.aisleOrder.invalid}") String> aisleOrder) {
}
