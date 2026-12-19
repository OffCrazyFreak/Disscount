package pingai.price.basket;

import java.util.Comparator;
import java.util.List;

/**
 * Plans a whole list over one store or two (#277). Prices are per item line, already multiplied by the amount; a store
 * missing an item holds null there. The split is judged on the items the best single store carries, so items it lacks
 * never count as savings.
 */
final class BasketPlanner {

    /** One store's line prices, in the same item order as every other store's. */
    record StorePrices(String storeId, double distanceKm, Long[] lineCents) {

        int itemsFound() {
            int found = 0;
            for (Long cents : lineCents) if (cents != null) found++;
            return found;
        }

        long totalCents() {
            long total = 0;
            for (Long cents : lineCents) if (cents != null) total += cents;
            return total;
        }
    }

    /** The two stores of a split; item i goes to the first store when atFirst[i], else to the second. */
    record Split(StorePrices first, StorePrices second, boolean[] onBasket, boolean[] atFirst, long totalCents,
                 long savingCents) {}

    record Plan(List<StorePrices> ranked, Split split) {}

    private final long minSavingCents;
    private final double minSavingPercent;

    BasketPlanner(long minSavingCents, double minSavingPercent) {
        this.minSavingCents = minSavingCents;
        this.minSavingPercent = minSavingPercent;
    }

    // Most items first, then the cheapest, then the nearest.
    private static final Comparator<StorePrices> RANK = Comparator.comparingInt(StorePrices::itemsFound).reversed()
            .thenComparingLong(StorePrices::totalCents)
            .thenComparingDouble(StorePrices::distanceKm);

    Plan plan(List<StorePrices> stores) {
        List<StorePrices> ranked = stores.stream().filter(store -> store.itemsFound() > 0).sorted(RANK).toList();

        if (ranked.isEmpty()) return new Plan(ranked, null);

        return new Plan(ranked, split(ranked.getFirst(), ranked));
    }

    private Split split(StorePrices best, List<StorePrices> stores) {
        boolean[] onBasket = new boolean[best.lineCents().length];
        for (int i = 0; i < onBasket.length; i++) onBasket[i] = best.lineCents()[i] != null;

        long single = best.totalCents();
        long bestPair = single;
        StorePrices bestA = null;
        StorePrices bestB = null;

        for (int a = 0; a < stores.size(); a++) {
            for (int b = a + 1; b < stores.size(); b++) {
                long total = pairTotal(stores.get(a), stores.get(b), onBasket, bestPair);
                if (total < bestPair) {
                    bestPair = total;
                    bestA = stores.get(a);
                    bestB = stores.get(b);
                }
            }
        }

        long saving = single - bestPair;
        if (bestA == null || !worthAnotherStop(saving, single)) return null;

        boolean[] atFirst = new boolean[onBasket.length];
        for (int i = 0; i < onBasket.length; i++) {
            if (!onBasket[i]) continue;
            Long first = bestA.lineCents()[i];
            Long second = bestB.lineCents()[i];
            atFirst[i] = second == null || (first != null && first <= second);
        }

        return new Split(bestA, bestB, onBasket, atFirst, bestPair, saving);
    }

    // Stops adding once the pair cannot beat the best so far, which prunes most of the pairs.
    private static long pairTotal(StorePrices a, StorePrices b, boolean[] onBasket, long limit) {
        long total = 0;
        for (int i = 0; i < onBasket.length; i++) {
            if (!onBasket[i]) continue;
            Long x = a.lineCents()[i];
            Long y = b.lineCents()[i];
            if (x == null && y == null) return Long.MAX_VALUE;
            total += x == null ? y : y == null ? x : Math.min(x, y);
            if (total >= limit) return Long.MAX_VALUE;
        }
        return total;
    }

    private boolean worthAnotherStop(long savingCents, long singleCents) {
        if (savingCents <= 0) return false;
        return savingCents >= minSavingCents || (singleCents > 0 && 100.0 * savingCents / singleCents >= minSavingPercent);
    }
}
