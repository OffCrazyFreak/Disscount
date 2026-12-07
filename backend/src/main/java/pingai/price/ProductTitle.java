package pingai.price;

import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.function.Function;

import pingai.price.PriceDtos.ChainPriceDto;

/**
 * A product's name and brand from its chains' own, as cijene.dev builds them for products outside its enrichment
 * file (service/routers/v1.py, prepare_product_response): the longest name and the shortest brand, first letter
 * upper and the rest lower. Ties keep the first chain, as Python's stable sort does.
 */
final class ProductTitle {

    private ProductTitle() {}

    static String name(List<ChainPriceDto> chains) {
        return pick(chains, ChainPriceDto::name, Comparator.comparingInt(String::length).reversed());
    }

    static String brand(List<ChainPriceDto> chains) {
        return pick(chains, ChainPriceDto::brand, Comparator.comparingInt(String::length));
    }

    private static String pick(List<ChainPriceDto> chains, Function<ChainPriceDto, String> field, Comparator<String> order) {
        return chains.stream()
                .map(field)
                .filter(Objects::nonNull)
                .filter(text -> !text.isEmpty())
                .min(order)
                .map(ProductTitle::capitalize)
                .orElse(null);
    }

    static String capitalize(String text) {
        int first = text.codePointAt(0);
        String rest = text.substring(Character.charCount(first));

        return Character.toString(Character.toTitleCase(first)) + rest.toLowerCase(Locale.ROOT);
    }
}
