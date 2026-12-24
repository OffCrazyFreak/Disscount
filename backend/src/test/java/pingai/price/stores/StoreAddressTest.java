package pingai.price.stores;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class StoreAddressTest {

    @Test
    void dropsAPostcodeAndTownOrAStoreCodeAndChainAfterTheStreet() {
        assertThat(StoreDirectoryService.withoutTrailer("Ilica 1, 10000 Zagreb")).isEqualTo("Ilica 1");
        assertThat(StoreDirectoryService.withoutTrailer("Riva 2 12345 Čakovec")).isEqualTo("Riva 2");
    }

    @Test
    void keepsAPlainStreetAndAMissingAddress() {
        assertThat(StoreDirectoryService.withoutTrailer(" Avenija Dubrovnik 16 ")).isEqualTo("Avenija Dubrovnik 16");
        assertThat(StoreDirectoryService.withoutTrailer(null)).isNull();
    }
}
