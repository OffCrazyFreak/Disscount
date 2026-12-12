package pingai.price;

import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class SearchCatalogueTest {

    private static final SearchCatalogue.Snapshot SNAPSHOT = new SearchCatalogue.Snapshot("test",
            new SearchVocabulary(Map.of()),
            Map.of("mlijeko", Set.of("milk"), "biljno mlijeko", Set.of("plant-milk")),
            Map.of("milk", "dairy", "plant-milk", "dairy"));

    @Test
    void aNameOfSeveralWordsInTheQueryWinsOverItsWords() {
        assertThat(SNAPSHOT.typesFor(List.of("biljno", "mlijeko", "1l"), "biljno mlijeko 1l")).containsExactly("plant-milk");
        assertThat(SNAPSHOT.typesFor(List.of("mlijeko", "1l"), "mlijeko 1l")).containsExactly("milk");
    }
}
