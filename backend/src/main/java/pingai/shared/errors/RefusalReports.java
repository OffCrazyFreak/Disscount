package pingai.shared.errors;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.LongAdder;

import io.sentry.Sentry;
import io.sentry.SentryLevel;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Tells us once an hour how many calls got a 429, with nothing about who asked or for what. */
@Component
class RefusalReports {

    // Static, so the exception handler also counts in the web slice tests, which load no component.
    private static final Map<String, LongAdder> REFUSED = new ConcurrentHashMap<>();

    static void count(String messageCode) {
        REFUSED.computeIfAbsent(messageCode, code -> new LongAdder()).increment();
    }

    // Outside any request, so the report cannot carry an address, a search or a visitor.
    @Scheduled(cron = "0 7 * * * *", zone = "UTC")
    void report() {
        REFUSED.forEach((code, refused) -> {
            long count = refused.sumThenReset();
            if (count > 0) send(code, count);
        });
    }

    private void send(String code, long count) {
        Sentry.captureMessage("Refused " + count + " calls in the last hour: " + code, scope -> {
            scope.setLevel(SentryLevel.WARNING);
            scope.setFingerprint(List.of("refused-calls", code));
        });
    }
}
