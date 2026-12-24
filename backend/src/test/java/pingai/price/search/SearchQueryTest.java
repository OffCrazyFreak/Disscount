package pingai.price.search;

import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class SearchQueryTest {

    private static final SearchVocabulary VOCABULARY = new SearchVocabulary(Map.of(
            "mlijeko", 1500, "mlijko", 1, "miko", 5, "cokolada", 2500, "coca", 900, "cola", 1000, "deo", 300, "dezodorans", 2000));

    private static SearchQuery parse(String text) {
        return SearchQuery.parse(text, VOCABULARY, SearchSynonyms.load(), words -> Set.of("mlijeka"));
    }

    @Test
    void foldsDiacriticsAndCaseAsTheWorkerDoes() {
        assertThat(parse("  ČOKOLADA  ").folded()).isEqualTo("cokolada");
        assertThat(SearchFolding.fold("Đumbir ŠŽĆ")).isEqualTo("dumbir szc");
    }

    @Test
    void foldsEveryListedLetterToOneLetter() {
        assertThat(SearchFolding.fold("ČĆĐŠŽÄÖÜßÉÈÊËÁÀÂÍÌÎÓÒÔÚÙÛÑ")).isEqualTo("ccdszaouseeeeaaaiiiooouuun");
        assertThat(SearchFolding.fold("Nescafé")).isEqualTo("nescafe");
    }

    @Test
    void parsesEverySynonymIntoValidFullTextWords() {
        for (String query : List.of("kokakola", "koka kola", "dezodorans", "kondicioner")) {
            SearchQuery parsed = parse(query);

            assertThat(parsed.allWords()).matches("[a-z0-9:*()| &]+");
        }

        assertThat(parse("kokakola").folded()).isEqualTo("coca cola");
    }

    @Test
    void readsOneLetterAsNothingToSearch() {
        assertThat(parse("a").isEmpty()).isTrue();
        assertThat(parse("%%").isEmpty()).isTrue();
        assertThat(parse("ab").isEmpty()).isFalse();
    }

    @Test
    void mapsATypoAndARareSpellingToTheCommonWordWithItsFirstLetter() {
        assertThat(parse("mlieko").words()).containsExactly("mlijeko");
        assertThat(parse("mlijko").words()).containsExactly("mlijeko");
        assertThat(parse("cokolda").words()).containsExactly("cokolada");
        assertThat(parse("mliko").words()).containsExactly("mlijeko");
        assertThat(parse("xlijeko").words()).containsExactly("xlijeko");
    }

    @Test
    void neverTakesADictionaryWordForATypo() {
        assertThat(parse("mlijeka").words()).containsExactly("mlijeka");
    }

    @Test
    void leavesAWordStillBeingTypedForItsPrefixMatch() {
        assertThat(parse("mlije").words()).containsExactly("mlije");
        assertThat(parse("mlije").allWords()).isEqualTo("(mlije:*)");
        assertThat(parse("mlije").allExact()).isEqualTo("(mlije)");
    }

    @Test
    void replacesAPhraseAndAddsAWordsSynonyms() {
        assertThat(parse("Koka kola").folded()).isEqualTo("coca cola");
        assertThat(parse("dezodorans").allWords()).isEqualTo("(dezodorans:* | deo:*)");
        assertThat(parse("dezodorans muski").anyWord()).isEqualTo("(dezodorans | deo) | (muski:*)");
    }

    @Test
    void neverMatchesASmallWordAUnitOrAShortNumberAlone() {
        assertThat(parse("pasta za zube").anyWord()).isEqualTo("(pasta) | (zube:*)");
        assertThat(parse("pasta za zube").allWords()).isEqualTo("(pasta) & (za) & (zube:*)");
        assertThat(parse("mlijeko 1 l").anyWord()).isEqualTo("(mlijeko)");
        assertThat(parse("mlijeko 10 cl").anyWord()).isEqualTo("(mlijeko)");
        assertThat(parse("mlijeko 6 x 500 gr").anyWord()).isEqualTo("(mlijeko)");
        assertThat(parse("mlijeko 1l").anyWord()).isEqualTo("(mlijeko)");
        assertThat(parse("mlijeko 1500g").anyWord()).isEqualTo("(mlijeko)");
        assertThat(parse("mlijeko 2024").anyWord()).isEqualTo("(mlijeko) | (2024:*)");
    }

    @Test
    void keepsAShortWordThatChangesTheMeaning() {
        assertThat(parse("kruh bez glutena").anyWord()).isEqualTo("(kruh) | (bez) | (glutena:*)");
    }

    @Test
    void asksForAllWordsWhenEveryWordIsSmall() {
        assertThat(parse("za 100 g").anyWord()).isEqualTo(parse("za 100 g").allWords());
    }

    @Test
    void readsABarcodeAsAProductKey() {
        assertThat(parse("003850000000001").key()).isEqualTo("3850000000001");
        assertThat(parse("konzum:123").key()).isEqualTo("konzum:123");
        assertThat(parse("kruh").key()).isNull();
    }
}
