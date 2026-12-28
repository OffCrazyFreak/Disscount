package pingai.price.search;

import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class SearchCatalogueTest {

    private static final SearchCatalogue.Snapshot SNAPSHOT = new SearchCatalogue.Snapshot("test",
            new SearchVocabulary(Map.of()),
            Map.of("mlijeko", Set.of("milk"), "biljno mlijeko", Set.of("plant-milk"), "hrana za pse",
                    Set.of("dog-food-wet", "dog-food-dry"), "vlazna hrana za pse", Set.of("dog-food-wet")),
            Map.of("milk", "dairy", "plant-milk", "dairy"), new SearchVariants(List.of()), Map.of());

    @Test
    void aNameOfSeveralWordsInTheQueryWinsOverItsWords() {
        assertThat(typesFor(List.of("biljno", "mlijeko", "1l"), "biljno mlijeko 1l")).containsExactly("plant-milk");
        assertThat(typesFor(List.of("mlijeko", "1l"), "mlijeko 1l")).containsExactly("milk");
    }

    @Test
    void theWholeQueryAndThenTheLongestNameInsideItWin() {
        assertThat(typesFor(List.of("vlazna", "hrana", "za", "pse"), "vlazna hrana za pse"))
                .containsExactly("dog-food-wet");
        assertThat(typesFor(List.of("vlazna", "hrana", "za", "pse", "1kg"), "vlazna hrana za pse 1kg"))
                .containsExactly("dog-food-wet");
    }

    @Test
    void aSizeKeepsTheOtherTypesThatMentionTheName() {
        Set<String> names = SNAPSHOT.typeNamesIn(List.of("mlijeko", "400", "g"), "mlijeko 400 g");

        assertThat(SNAPSHOT.typesMentioning(names)).containsExactlyInAnyOrder("milk", "plant-milk");
    }

    private static Set<String> typesFor(List<String> words, String folded) {
        return SNAPSHOT.typesNamed(SNAPSHOT.typeNamesIn(words, folded));
    }
}
