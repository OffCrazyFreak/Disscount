package pingai.price.stores;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class StoreAddressTest {

    @Test
    void dropsAPostcodeAndTownOrAStoreCodeAndChainAfterTheStreet() {
        assertThat(StoreDirectoryService.withoutTrailer("Ilica 1, 10000 Zagreb")).isEqualTo("Ilica 1");
        assertThat(StoreDirectoryService.withoutTrailer("Riva 2 12345 Čakovec")).isEqualTo("Riva 2");
        assertThat(StoreDirectoryService.withoutTrailer("Ilica 1,\u00a010000\u00a0Zagreb")).isEqualTo("Ilica 1");
    }

    @Test
    void keepsAPlainStreetAndAMissingAddress() {
        assertThat(StoreDirectoryService.withoutTrailer(" Avenija Dubrovnik 16 ")).isEqualTo("Avenija Dubrovnik 16");
        assertThat(StoreDirectoryService.withoutTrailer("\u00a0Ilica 1\u00a0")).isEqualTo("Ilica 1");
        assertThat(StoreDirectoryService.withoutTrailer(null)).isNull();
    }
}
