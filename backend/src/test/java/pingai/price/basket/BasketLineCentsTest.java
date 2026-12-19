package pingai.price.basket;

import java.math.BigDecimal;
import java.util.List;

import pingai.price.basket.BasketDtos.BasketItemRequest;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class BasketLineCentsTest {

    @Test
    void roundsAWeighedAmountAsAReceiptDoes() {
        // 0.29 x 50 is 14.4999... in doubles, which Math.round takes down to 14.
        assertThat(BasketService.cents(50, new BigDecimal("0.29"))).isEqualTo(15);
        assertThat(BasketService.cents(129, BigDecimal.TWO)).isEqualTo(258);
        assertThat(BasketService.cents(99, new BigDecimal("0.5"))).isEqualTo(50);
    }

    @Test
    void addsTheAmountsOfOneProductWithoutLosingACent() {
        var amounts = BasketService.amounts(List.of(
                new BasketItemRequest("3850000000001", 0.01), new BasketItemRequest("03850000000001", 0.06)));

        assertThat(amounts).containsOnlyKeys("3850000000001");
        assertThat(BasketService.cents(50, amounts.get("3850000000001"))).isEqualTo(4);
    }
}
