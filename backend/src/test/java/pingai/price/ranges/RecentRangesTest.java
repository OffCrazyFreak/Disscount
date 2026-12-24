package pingai.price.ranges;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import pingai.price.PriceDtos.MoneyDto;
import pingai.price.ranges.PriceRangeDtos.PriceRangeDto;
import pingai.price.ranges.RecentRanges.Asked;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class RecentRangesTest {

    private static final Instant NOON = Instant.parse("2026-12-24T11:00:00Z");
    private static final List<PriceRangeDto> MILK = List.of(new PriceRangeDto("1", MoneyDto.euro(99), MoneyDto.euro(135)));

    private static Asked asked(String version, String city) {
        return new Asked(version, null, List.of("1"), List.of("spar"), List.of(city));
    }

    @Test
    void keepsAnAnswerForAnHourAndOnlyForItsImport() {
        Clock clock = mock(Clock.class);
        when(clock.instant()).thenReturn(NOON);
        RecentRanges recent = new RecentRanges(clock);

        recent.keep(asked("monday", "Split"), MILK);

        assertThat(recent.find(asked("monday", "Split"))).contains(MILK);
        assertThat(recent.find(asked("tuesday", "Split"))).isEmpty();

        when(clock.instant()).thenReturn(NOON.plus(RecentRanges.KEPT).plusSeconds(1));
        assertThat(recent.find(asked("monday", "Split"))).isEmpty();
    }

    @Test
    void dropsTheAnswerNobodyAskedForLongest() {
        RecentRanges recent = new RecentRanges(Clock.fixed(NOON, ZoneOffset.UTC));

        recent.keep(asked("monday", "Split"), MILK);
        recent.keep(asked("monday", "Zadar"), MILK);

        for (int town = 0; town < RecentRanges.MAX_ENTRIES - 1; town++) {
            recent.find(asked("monday", "Split"));
            recent.keep(asked("monday", "Town " + town), MILK);
        }

        assertThat(recent.find(asked("monday", "Split"))).isPresent();
        assertThat(recent.find(asked("monday", "Zadar"))).isEmpty();
    }
}
