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
    void replacesReviewedAliasesBeforeTheDictionaryAndTypoMatcher() {
        SearchVocabulary vocabulary = new SearchVocabulary(Map.of("maslaca", 2000, "maslina", 2000));
        SearchSynonyms synonyms = SearchSynonyms.load();

        assertThat(SearchQuery.parse("putra", vocabulary, synonyms, Set::copyOf).words()).containsExactly("maslac");
        assertThat(SearchQuery.parse("putar", vocabulary, synonyms, words -> Set.of()).words()).containsExactly("maslac");
        assertThat(parse("paradajz").words()).containsExactly("rajcica");
        assertThat(parse("paradajza").words()).containsExactly("rajcica");
        assertThat(parse("mlijko pomidor").allWords()).contains("mlijeko", "rajcica", "pomidor").doesNotContain("mlijko");
        assertThat(parse("pomidor").words()).containsExactly("rajcica");
        assertThat(parse("boranija").words()).containsExactly("mahune");
        assertThat(parse("boranije").words()).containsExactly("mahune");
        assertThat(parse("viršle").words()).containsExactly("hrenovke");
        assertThat(parse("viršla").words()).containsExactly("hrenovke");
    }

    @Test
    void keepsSizesAndIntentModifiersAroundRewrittenTerms() {
        assertThat(parse("2 x 250 g putra").words()).containsExactly("2", "x", "250", "g", "maslac");
        assertThat(parse("putar 250g").words()).containsExactly("maslac", "250g");
        assertThat(parse("umak od paradajza").words()).containsExactly("umak", "od", "rajcica");
        assertThat(parse("viršle bez glutena").words()).containsExactly("hrenovke", "bez", "glutena");
        assertThat(parse("extra virgin olive oil 1l").words())
                .containsExactly("extra", "virgin", "maslinovo", "ulje", "1l");
    }

    @Test
    void keepsLiteralPhrasesRequiredWhenTheirWordsHaveOtherMeanings() {
        SearchQuery pastry = parse("putar štangica 40 g");
        assertThat(pastry.words()).containsExactly("putar", "stangica", "40", "g");
        assertThat(pastry.anyWord()).isEqualTo(pastry.allWords());

        SearchQuery pepper = parse("svježa paprika paradajz");
        assertThat(pepper.words()).containsExactly("svjeza", "paprika", "paradajz");
        assertThat(pepper.anyWord()).isEqualTo(pepper.allWords());
    }

    @Test
    void keepsProtectedLiteralsThroughTypoCorrectionAndFallback() {
        SearchVocabulary vocabulary = new SearchVocabulary(Map.of(
                "diva", 900, "belje", 800, "nutrino", 700, "pompadur", 600, "fontana", 500, "alkohol", 400, "juha", 300));
        SearchSynonyms synonyms = SearchSynonyms.load();

        for (String literal : List.of("divka", "becel", "nutrilon", "pompadour", "fondan", "alkopop", "jufka")) {
            SearchQuery parsed = SearchQuery.parse(literal + " klasik", vocabulary, synonyms, words -> Set.of());

            assertThat(parsed.words()).containsExactly(literal, "klasik");
            assertThat(parsed.anyWord()).isEqualTo(parsed.allWords());
        }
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
