package pingai.price.ranges;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import pingai.price.ranges.PriceRangeDtos.PriceRangeDto;

/** Answers of the last hour, because many towns at once take seconds and people page back and forth over them. */
final class RecentRanges {

    static final Duration KEPT = Duration.ofHours(1);

    // At the largest request (100 products, 1,000 towns) this stays around 20 MB.
    static final int MAX_ENTRIES = 200;

    /** The newest import and search rebuild are part of it, so an answer ends with the prices and links it came from. */
    record Asked(String version, String rebuiltAt, List<String> keys, List<String> chains, List<String> cities) {}

    private record Kept(List<PriceRangeDto> items, Instant until) {}

    private final Clock clock;

    private final Map<Asked, Kept> answers = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<Asked, Kept> eldest) {
            return size() > MAX_ENTRIES;
        }
    };

    RecentRanges(Clock clock) {
        this.clock = clock;
    }

    synchronized Optional<List<PriceRangeDto>> find(Asked asked) {
        Kept kept = answers.get(asked);

        return kept == null || clock.instant().isAfter(kept.until()) ? Optional.empty() : Optional.of(kept.items());
    }

    synchronized void keep(Asked asked, List<PriceRangeDto> items) {
        answers.put(asked, new Kept(items, clock.instant().plus(KEPT)));
    }
}
