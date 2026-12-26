package pingai.price;

import java.util.Optional;

import pingai.price.PriceDtos.ProductTaxonomyDto;
import org.springframework.jdbc.core.JdbcTemplate;

/** Where the category pages list a product: only a checked label or a sure guess places it, so every screen agrees. */
public final class ProductPlacements {

    private ProductPlacements() {}

    /** Empty when the main key has no checked label or sure guess. */
    public static Optional<ProductTaxonomyDto> of(JdbcTemplate jdbc, String mainKey) {
        return jdbc.query("select aisle_id, type_id from prices.search_product where key = ? and type_sure",
                (rs, row) -> new ProductTaxonomyDto(mainKey, rs.getString("aisle_id"), rs.getString("type_id")), mainKey)
                .stream().findFirst();
    }
}
