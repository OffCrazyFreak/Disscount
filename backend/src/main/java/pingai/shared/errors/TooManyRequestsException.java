package pingai.shared.errors;

public class TooManyRequestsException extends RuntimeException {

    private final long retryAfterSeconds;

    private final String reason;

    public TooManyRequestsException(String message, long retryAfterSeconds) {
        this(message, retryAfterSeconds, message);
    }

    /** For refusals that share a message but have another cause, which our hourly report tells apart. */
    public TooManyRequestsException(String message, long retryAfterSeconds, String reason) {
        super(message);
        this.retryAfterSeconds = retryAfterSeconds;
        this.reason = reason;
    }

    public String getReason() {
        return reason;
    }

    public long getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
