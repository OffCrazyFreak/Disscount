package pingai.price;

import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import pingai.price.PriceDtos.ChainPriceDto;

/** The chains' brands that a label replaced (issue #920), so no page falls back to a filler the search hides. */
final class LabelledBrands {

    private LabelledBrands() {}

    static Set<String> among(JdbcTemplate jdbc, Map<String, List<ChainPriceDto>> prices) {
        String[] brands = prices.values().stream().flatMap(Collection::stream).map(ChainPriceDto::brand)
                .filter(Objects::nonNull).distinct().toArray(String[]::new);

        return new HashSet<>(jdbc.queryForList("select brand from catalogue.brand_label where brand = any(?)",
                String.class, (Object) brands));
    }
}
