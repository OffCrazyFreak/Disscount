package pingai.price;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import pingai.price.PriceDtos.AskedProductDto;
import pingai.price.PriceDtos.ChainPriceDto;
import pingai.price.PriceDtos.PriceMetaDto;
import pingai.price.PriceDtos.PriceProductDto;
import pingai.price.PriceDtos.ProductsDto;
import pingai.shared.CanonicalBarcode;
import pingai.shared.errors.NotFoundException;

/** Products by their keys with each chain's prices, answering as cijene.dev's /v1/products/{ean} does. */
@Service
// One snapshot, so an import committing between the version read and the price query cannot mix two days.
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
class ProductLookup {

    // A code that moved to another barcode names this one only when no current code does.
    private static final String NAMES = """
            with codes as (
                select cp.id, cp.name, cp.brand, cp.replaced_on from prices.product p
                join prices.chain_product cp on cp.product_id = p.id
                where p.key = any(?) and cp.name is not null
            )
            select name, case when l.brand is null then codes.brand end as brand,
                   case when not l.only_in_title then l.label end as label
            from codes left join catalogue.brand_label l on l.brand = codes.brand
            where (replaced_on is null) = exists (select 1 from codes where replaced_on is null)
            order by id
            """;

    private final JdbcTemplate jdbc;

    ProductLookup(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * The prices of every key linked to the product. A named product no store offers now answers without chains, so its
     * page can say so and show its history. 404 when none of the keys is known or named, or none of the asked chains has
     * a price for it.
     */
    public PriceProductDto product(String key, Collection<String> chains) {
        Set<String> askedChains = chains.stream().map(chain -> chain.toLowerCase(Locale.ROOT)).collect(Collectors.toSet());

        return new Reading(List.of(key)).product(key, askedChains)
                .orElseThrow(() -> new NotFoundException("error.price.productNotFound"));
    }

    /** Each asked key once, in their order, without a product where a lookup of that key alone would answer 404. */
    public ProductsDto products(Collection<String> keys) {
        Reading reading = new Reading(keys);
        List<AskedProductDto> items = keys.stream().distinct()
                .map(key -> new AskedProductDto(key, reading.product(key, Set.of()).orElse(null))).toList();

        return new ProductsDto(items, reading.meta);
    }

    /** Everything the products need, read for all of them at once. */
    private final class Reading {

        private final PriceMetaDto meta;
        private final Map<String, ProductLinks.Linked> linked;
        private final Map<String, List<ChainPriceDto>> prices;
        private final Set<String> labelledBrands;
        private final Map<String, ShownProduct> shown;

        Reading(Collection<String> keys) {
            meta = ImportedVersion.readGrouped(jdbc);
            linked = ProductLinks.resolve(jdbc,
                    keys.stream().map(CanonicalBarcode::of).distinct().toArray(String[]::new));
            prices = ChainPrices.live(jdbc, ProductLinks.pairs(linked));
            labelledBrands = LabelledBrands.among(jdbc, prices);
            shown = ShownProduct.byKey(jdbc, linked.values().stream().map(ProductLinks.Linked::canonicalKey).toList());
        }

        Optional<PriceProductDto> product(String asked, Set<String> askedChains) {
            ProductLinks.Linked product = linked.get(CanonicalBarcode.of(asked));
            ShownProduct shownProduct = shown.getOrDefault(product.canonicalKey(), ShownProduct.NONE);
            List<ChainPriceDto> priced = prices.getOrDefault(product.key(), List.of()).stream()
                    .filter(price -> askedChains.isEmpty() || askedChains.contains(price.chain())).toList();

            if (priced.isEmpty()) return askedChains.isEmpty() ? notOffered(product, shownProduct) : Optional.empty();

            String name = shownProduct.name() == null ? ProductTitle.name(priced) : shownProduct.name();
            String brand = shownProduct.brandDecided() ? shownProduct.brand() : ProductTitle.brand(priced, labelledBrands);

            return Optional.of(new PriceProductDto(product.key(), product.canonicalKey(), name, brand,
                    shownProduct.aisleId(), shownProduct.typeId(), shownProduct.quantity(), shownProduct.unit(), priced, meta));
        }

        private Optional<PriceProductDto> notOffered(ProductLinks.Linked product, ShownProduct shownProduct) {
            List<String> names = new ArrayList<>();
            List<String> brands = new ArrayList<>();
            List<String> labels = new ArrayList<>();

            jdbc.query(NAMES, (RowCallbackHandler) rs -> {
                names.add(rs.getString("name"));
                brands.add(rs.getString("brand"));
                if (rs.getString("label") != null) labels.add(rs.getString("label"));
            }, (Object) product.members().toArray(String[]::new));

            String storeBrand = labels.isEmpty() ? ProductTitle.shortestBrand(brands) : labels.getFirst();
            String brand = shownProduct.brandDecided() ? shownProduct.brand() : storeBrand;

            return Optional.ofNullable(ProductTitle.longestName(names))
                    .map(name -> new PriceProductDto(product.key(), product.canonicalKey(), name, brand,
                            shownProduct.aisleId(), shownProduct.typeId(), null, null,
                            List.of(), meta));
        }
    }
}
