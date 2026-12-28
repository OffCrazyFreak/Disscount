package pingai.price.search;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class SearchRequirementsTest {

    @Test
    void extractsExplicitClaimsAndKeepsTheProductWords() {
        assertClaim("kava without caffeine", "kava", "bez kofein");
        assertClaim("cola zero sugar", "cola", "bez secer");
        assertClaim("sok zero sugar added", "sok", "bez dodanog secer");
        assertClaim("sok bez dodatka šećera", "sok", "bez dodanog secer");
        assertClaim("bezalkoholno pivo", "pivo", "bez alkohol");
        assertClaim("kava bez kofeina", "kava", "bez kofein");
        assertClaim("kruh bez glutena", "kruh", "bez glutena");
        assertClaim("bezglutenski kruh", "kruh", "bez glutena");
        assertClaim("jogurt lactose-free", "jogurt", "bez laktoz");
        assertClaim("čokolada bez šećera", "cokolada", "bez secer");
        assertClaim("čokolada bez dodanog šećera", "cokolada", "bez dodanog secer");
    }

    @Test
    void leavesKeysLiteralCodesAndStandaloneModifiersIntact() {
        for (String text : List.of(" 5000112552232 ", "Konzum:PL-1500ml", "žarulja A60 E27 3000K", "ART-1500ML", "folija 38x8m",
                "senf ili kečap", "senf dijon", "tip C2G", "kruh glute", "Fanta Zero", "zero", "1500ml", "bez glutena", "bez laktoze bez šećera")) {
            SearchRequirements requirements = SearchRequirements.parse(text);
            assertThat(requirements.text()).isEqualTo(text);
            assertThat(requirements.predicate(new ArrayList<>())).isEmpty();
        }
    }

    @Test
    void normalizesQuantitiesToTheCatalogueUnits() {
        for (String text : List.of("voda 1 5 l", "voda 1,5 l", "voda 1.5L", "voda 1500ml", "voda 1.500 ml", "voda 3x500ml")) {
            SearchRequirements requirements = SearchRequirements.parse(text);
            List<Object> arguments = new ArrayList<>();

            assertThat(requirements.text()).isEqualTo("voda");
            assertThat(requirements.predicate(arguments)).isEqualTo(" and (s.size_unit = ? and s.size_amount = ?)");
            assertThat(arguments).containsExactly("l", new BigDecimal("1.5"));
        }

        SearchRequirements requirements = SearchRequirements.parse("jaja 10 komada");
        List<Object> arguments = new ArrayList<>();
        assertThat(requirements.text()).isEqualTo("jaja");
        assertThat(requirements.predicate(arguments)).contains("s.size_amount = ?", "s.folded_name ~ ?");
        assertThat(arguments.get(0)).isEqualTo("kom");
        assertThat((BigDecimal) arguments.get(1)).isEqualByComparingTo("10");
    }

    @Test
    void combinesSizeAndDietaryRequirementsInSqlArgumentOrder() {
        SearchRequirements requirements = SearchRequirements.parse("mlijeko bez laktoze 500 ml");
        List<Object> arguments = new ArrayList<>(List.of("first"));

        assertThat(requirements.text()).isEqualTo("mlijeko");
        assertThat(requirements.predicate(arguments)).contains("s.size_amount = ?) and (case when exists", "then ? = any(s.variants)");
        assertThat(arguments.subList(0, 4)).containsExactly("first", "l", new BigDecimal("0.5"), "bez laktoz");
    }

    @Test
    void extractsFlourDiaperAndMilkSpecifications() {
        for (String query : List.of("brašno tip 550", "brašno T-550", "pelene veličina 4", "pelene 4+", "Dukat mlijeko 2 8",
                "Dukat mlijeko 2,80 % m.m.", "Dukat mlijeko 2 8 1 l")) {
            SearchRequirements requirements = SearchRequirements.parse(query);

            assertThat(requirements.text()).isIn("brasno", "pelene", "dukat mlijeko");
            assertThat(requirements.predicate(new ArrayList<>())).startsWith(" and ");
        }
    }

    @Test
    void requiresZeroAndCocaColaEvidenceAlongsideTheRequestedSize() {
        SearchRequirements requirements = SearchRequirements.parse("Coca-Cola Zero 2 l");
        List<Object> arguments = new ArrayList<>();

        assertThat(requirements.text()).isEqualTo("coca cola");
        assertThat(requirements.predicate(arguments)).contains("s.size_amount = ?", "s.folded_name !~ ?", "lower(s.brand) ~ ?");
        assertThat(arguments).contains("(^| )(zero)( |$)", "(^| )(fanta)( |$)", "(^| )(coca ?cola)( |$)");
    }

    private static void assertClaim(String query, String product, String variant) {
        SearchRequirements requirements = SearchRequirements.parse(query);
        List<Object> arguments = new ArrayList<>();

        assertThat(requirements.text()).isEqualTo(product);
        assertThat(requirements.predicate(arguments)).startsWith(" and (case when exists");
        assertThat(arguments).hasSize(2).startsWith(variant);
    }
}
