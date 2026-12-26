package pingai.price;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import pingai.price.PriceDtos.HistoryPointDto;
import pingai.price.PriceDtos.MoneyDto;

/** One chain's price of a product over time, from the history rows of each code the chain lists it under. */
final class ChainHistory {

    /** A prices.chain_price_history row: no average and 0 stores when the code stopped selling. */
    record Row(long chainProductId, LocalDate date, Integer avgCents, Integer minCents, Integer maxCents, int stores) {}

    private ChainHistory() {}

    /**
     * Rows sorted by date, the last one before the range dated as its first day. A chain with several codes for one
     * product (511 of 985,075 product and chain pairs on dev, 2026-12-08) averages them by store count.
     */
    static List<HistoryPointDto> points(List<Row> rows, LocalDate from) {
        Map<Long, Row> latest = new LinkedHashMap<>();
        List<HistoryPointDto> points = new ArrayList<>();
        int next = 0;

        while (next < rows.size()) {
            LocalDate date = dayOf(rows.get(next), from);

            for (; next < rows.size() && dayOf(rows.get(next), from).equals(date); next++) {
                latest.put(rows.get(next).chainProductId(), rows.get(next));
            }

            HistoryPointDto point = combine(date, latest.values());

            if (points.isEmpty() || !samePrice(points.getLast(), point)) points.add(point);
        }

        return points;
    }

    private static LocalDate dayOf(Row row, LocalDate from) {
        return row.date().isBefore(from) ? from : row.date();
    }

    private static HistoryPointDto combine(LocalDate date, Collection<Row> codes) {
        List<Row> selling = codes.stream().filter(row -> row.stores() > 0).toList();

        if (selling.isEmpty()) return new HistoryPointDto(date, null, null, null, 0);

        int stores = selling.stream().mapToInt(Row::stores).sum();
        long weighted = selling.stream().mapToLong(row -> (long) row.avgCents() * row.stores()).sum();
        int min = selling.stream().mapToInt(Row::minCents).min().orElseThrow();
        int max = selling.stream().mapToInt(Row::maxCents).max().orElseThrow();

        return new HistoryPointDto(date, MoneyDto.euro(Math.round((double) weighted / stores)), MoneyDto.euro(min),
                MoneyDto.euro(max), stores);
    }

    private static boolean samePrice(HistoryPointDto a, HistoryPointDto b) {
        return Objects.equals(a.avgPrice(), b.avgPrice()) && Objects.equals(a.minPrice(), b.minPrice())
                && Objects.equals(a.maxPrice(), b.maxPrice()) && a.stores() == b.stores();
    }
}
