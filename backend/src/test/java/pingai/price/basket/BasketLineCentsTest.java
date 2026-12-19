package pingai.price.basket;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class BasketLineCentsTest {

    @Test
    void roundsAWeighedAmountAsAReceiptDoes() {
        // 0.29 x 50 is 14.4999... in doubles, which Math.round takes down to 14.
        assertThat(BasketService.cents(50, 0.29)).isEqualTo(15);
        assertThat(BasketService.cents(129, 2)).isEqualTo(258);
        assertThat(BasketService.cents(99, 0.5)).isEqualTo(50);
    }
}
