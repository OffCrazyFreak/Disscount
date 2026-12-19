package pingai.price.basket;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * An extra store is suggested only when it saves splitMinSavingCents or splitMinSavingPercent of the one-store total
 * (owner, 2026-12-19, after the replay on #277: "10€ or 10%"). The pair search covers the maxStores nearest stores.
 */
@ConfigurationProperties("basket")
record BasketProperties(
        @DefaultValue("1000") long splitMinSavingCents,
        @DefaultValue("10") double splitMinSavingPercent,
        @DefaultValue("300") int maxStores,
        @DefaultValue("10") int shownStores
) {
}
