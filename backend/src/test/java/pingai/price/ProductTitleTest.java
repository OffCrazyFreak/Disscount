package pingai.price;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;

import pingai.price.PriceDtos.ChainPriceDto;
import pingai.price.PriceDtos.MoneyDto;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ProductTitleTest {

    private static ChainPriceDto chain(String name, String brand) {
        MoneyDto price = MoneyDto.euro(100);

        return new ChainPriceDto("konzum", "1", name, brand, null, null, null, price, price, price, LocalDate.of(2026, 12, 7));
    }

    @Test
    void takesTheLongestNameAndTheShortestBrandWithOnlyTheFirstLetterUpper() {
        List<ChainPriceDto> chains = List.of(chain("ŠLAG 200ML", "DUKAT D.D."), chain("Šlag Dukat za kuhanje 200 ml", "Dukat"),
                chain(null, ""));

        assertThat(ProductTitle.name(chains)).isEqualTo("Šlag dukat za kuhanje 200 ml");
        assertThat(ProductTitle.brand(chains, Set.of())).isEqualTo("Dukat");
    }

    @Test
    void keepsTheFirstChainOnATieAndGivesNullWithoutNames() {
        assertThat(ProductTitle.name(List.of(chain("AB", null), chain("CD", null)))).isEqualTo("Ab");
        assertThat(ProductTitle.brand(List.of(chain("AB", null)), Set.of())).isNull();
    }
}
