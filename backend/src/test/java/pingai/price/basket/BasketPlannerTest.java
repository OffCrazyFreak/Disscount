package pingai.price.basket;

import java.util.List;

import pingai.price.basket.BasketPlanner.StorePrices;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class BasketPlannerTest {

    // The owner's rule from the replay (#277, 2026-12-19): an extra store only for 10 EUR or 10%.
    private final BasketPlanner planner = new BasketPlanner(1000, 10);

    private static StorePrices store(String id, double km, Long... cents) {
        return new StorePrices(id, km, cents);
    }

    @Test
    void ranksStoresByItemsFoundThenTotalThenDistance() {
        var plan = planner.plan(List.of(
                store("far", 3, 100L, 100L, null),
                store("cheap but far", 4, 90L, 90L, 90L),
                store("cheap", 2, 90L, 90L, 90L),
                store("near", 1, 95L, 95L, 95L),
                store("empty", 0.5, null, null, null)));

        assertThat(plan.ranked()).extracting(StorePrices::storeId)
                .containsExactly("cheap", "cheap but far", "near", "far");
    }

    @Test
    void suggestsASecondStoreWhenItSavesTenPercent() {
        // Best single 10.00 EUR; splitting saves 1.20 EUR (12%), under 10 EUR but over 10%.
        var plan = planner.plan(List.of(
                store("a", 1, 400L, 600L),
                store("b", 2, 600L, 480L)));

        var split = plan.split();
        assertThat(split).isNotNull();
        assertThat(split.totalCents()).isEqualTo(880);
        assertThat(split.savingCents()).isEqualTo(120);
        assertThat(split.atFirst()).containsExactly(true, false);
    }

    @Test
    void suggestsASecondStoreWhenItSavesTenEuros() {
        // 150.00 EUR at either store, 10.00 EUR less over both: under 10% but exactly 10 EUR.
        var plan = planner.plan(List.of(
                store("a", 1, 10_000L, 5_000L),
                store("b", 2, 9_000L, 6_000L)));

        assertThat(plan.split()).isNotNull();
        assertThat(plan.split().savingCents()).isEqualTo(1_000);
    }

    @Test
    void keepsOneStoreWhenTheSavingIsSmall() {
        // 0.50 EUR on 10.00 EUR: 5%, the typical replay saving, stays a single store.
        var plan = planner.plan(List.of(
                store("a", 1, 500L, 500L),
                store("b", 2, 450L, 600L)));

        assertThat(plan.split()).isNull();
    }

    @Test
    void judgesTheSplitOnlyOnItemsTheBestStoreCarries() {
        // The best store lacks the third item, so a store that has it cheaply cannot count it as a saving.
        var plan = planner.plan(List.of(
                store("best", 1, 100L, 100L, null),
                store("other", 2, 500L, null, 1L),
                store("partial", 3, 50L, null, null)));

        var split = plan.split();
        assertThat(plan.ranked().getFirst().storeId()).isEqualTo("best");
        assertThat(split).isNotNull();
        assertThat(split.onBasket()).containsExactly(true, true, false);
        assertThat(split.totalCents()).isEqualTo(150);
        assertThat(split.savingCents()).isEqualTo(50);
    }

    @Test
    void neverPairsStoresThatTogetherMissAnItem() {
        var plan = planner.plan(List.of(
                store("whole", 1, 1_000L, 1_000L),
                store("x", 2, 100L, null),
                store("y", 3, 100L, null)));

        assertThat(plan.split()).isNotNull();
        assertThat(plan.split().first().storeId()).isEqualTo("whole");
        assertThat(plan.split().totalCents()).isEqualTo(1_100);
    }
}
