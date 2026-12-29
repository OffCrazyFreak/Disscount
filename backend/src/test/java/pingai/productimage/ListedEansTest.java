package pingai.productimage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.Stream;

import pingai.productimage.ProductImageDtos.ListedEansDto;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class ListedEansTest {

    private static final LocalDate NEWEST = LocalDate.of(2026, 12, 23);

    private final ProductImageSetRepository sets = mock(ProductImageSetRepository.class);

    @BeforeEach
    void listTwoProducts() {
        when(sets.findNewestArchiveDate()).thenReturn(NEWEST);
        when(sets.findListedEans(any())).thenAnswer(call -> {
            Thread.sleep(50);
            return List.of("3850104047046", "5449000000996");
        });
    }

    @Test
    void callersAtTheSameTimeShareOneRead() throws Exception {
        ListedEans listed = new ListedEans(sets, Duration.ofMinutes(10));
        Callable<ListedEansDto> call = listed::current;

        try (ExecutorService callers = Executors.newFixedThreadPool(8)) {
            for (Future<ListedEansDto> answer : callers.invokeAll(Stream.generate(() -> call).limit(8).toList())) {
                assertThat(answer.get()).isSameAs(listed.current());
            }
        }

        verify(sets).findListedEans(NEWEST.minusDays(13));
    }

    @Test
    void anOldCopyIsReadAgain() {
        ListedEans listed = new ListedEans(sets, Duration.ZERO);

        listed.current();
        listed.current();

        verify(sets, times(2)).findListedEans(any());
    }

    @Test
    void nothingIsListedBeforeTheFirstImport() {
        when(sets.findNewestArchiveDate()).thenReturn(null);

        assertThat(new ListedEans(sets, Duration.ofMinutes(10)).current().eans()).isEmpty();
    }
}
