package pingai.shared.errors;

import io.sentry.ScopeCallback;
import io.sentry.Sentry;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.springframework.context.support.StaticMessageSource;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.times;

class RefusalReportsTest {

    @Test
    void reportsRefusedCallsOnceAndStartsTheCountAgain() {
        var handler = new GlobalExceptionHandler(new StaticMessageSource());
        var reports = new RefusalReports();

        try (MockedStatic<Sentry> sentry = mockStatic(Sentry.class)) {
            handler.handleTooManyRequests(new TooManyRequestsException("error.test.refused", 5));
            handler.handleTooManyRequests(new TooManyRequestsException("error.test.refused", 5));

            reports.report();
            reports.report();

            sentry.verify(() -> Sentry.captureMessage(
                    eq("Refused 2 calls in the last hour: error.test.refused"), any(ScopeCallback.class)), times(1));
        }
    }
}
