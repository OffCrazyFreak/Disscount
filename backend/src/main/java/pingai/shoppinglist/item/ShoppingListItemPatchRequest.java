package pingai.shoppinglist.item;

import java.math.BigDecimal;
import java.util.Optional;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

/**
 * Every field may be left out, and a left out field keeps its stored value. The Optional fields also take an explicit
 * null, which clears them (the device sends one for the captured prices on an untick); the others ignore a null, as their columns need a
 * value and a missing EAN must never unlink a product.
 */
// A class, not a record: Jackson calls a setter only for a key that is present, so an absent Optional stays null,
// while a record gets an empty Optional for it and could not tell "left out" from "cleared".
@Getter
@Setter
@SuppressWarnings("OptionalUsedAsFieldOrParameterType")
public class ShoppingListItemPatchRequest {

    @Schema(nullable = true)
    @Size(max = 255, message = "{validation.ean.tooLong}")
    private String ean;

    @Schema(nullable = true)
    private Optional<@Size(max = 255, message = "{validation.brand.tooLong}") String> brand;

    @Schema(nullable = true)
    @Pattern(regexp = "[\\s\\S]*\\S[\\s\\S]*", message = "{validation.productName.required}")
    @Size(max = 255, message = "{validation.productName.tooLong}")
    private String name;

    @Schema(nullable = true)
    private Optional<@Size(max = 255, message = "{validation.quantity.tooLong}") String> quantity;

    @Schema(nullable = true)
    private Optional<@Size(max = 255, message = "{validation.unit.tooLong}") String> unit;

    @Schema(nullable = true)
    @Min(value = 1, message = "{validation.amount.min}")
    @Max(value = ShoppingListItemRequest.MAX_AMOUNT, message = "{validation.amount.max}")
    private Integer amount;

    @Schema(nullable = true)
    private Boolean isChecked;

    @Schema(nullable = true)
    private Optional<@Pattern(regexp = "^[a-z0-9_-]+$", message = "{validation.chainCode.invalid}")
            @Size(max = 255, message = "{validation.chainCode.tooLong}") String> chainCode;

    @Schema(nullable = true)
    private Optional<@DecimalMin(value = "0", message = "{validation.price.negative}")
            @DecimalMax(value = "999999.9999", message = "{validation.price.tooLarge}") BigDecimal> avgPrice;

    @Schema(nullable = true)
    private Optional<@DecimalMin(value = "0", message = "{validation.price.negative}")
            @DecimalMax(value = "999999.9999", message = "{validation.price.tooLarge}") BigDecimal> storePrice;
}
