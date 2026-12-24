package pingai.price;

import java.time.Duration;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pingai.price.PriceDtos.SearchVersionDto;

/** Lets Cloudflare keep a price answer until the next import, when its address names the rebuild it belongs to. */
@Component
public class KeptAnswers {

    /** Raise it when ranking or an answer's fields change, since a deploy alone leaves the rebuild as it is; PRICE_FORM in the web app follows. */
    public static final String FORM = "1";

    static final String EDGE_HEADER = "CDN-Cache-Control";

    private static final Duration IN_BROWSER = Duration.ofMinutes(5);

    private final JdbcTemplate jdbc;

    KeptAnswers(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Call it with the answer already read: an import that came in between then shows, and the answer is not kept. */
    public <T> ResponseEntity<T> of(HttpServletRequest request, T answer) {
        boolean kept = FORM.equals(request.getParameter("f")) && isCurrent(request.getParameter("v"));
        CacheControl browser = CacheControl.maxAge(IN_BROWSER);

        return ResponseEntity.ok()
                .cacheControl(kept ? browser.cachePublic() : browser.cachePrivate())
                .header(EDGE_HEADER, kept ? "public, max-age=86400" : "no-store")
                .body(answer);
    }

    // Prices are saved minutes before the search is rebuilt, so an import newer than the rebuild stops the keeping.
    private boolean isCurrent(String rebuiltAt) {
        SearchVersionDto last = SearchRebuild.read(jdbc);

        return last.current() && last.rebuiltAt().equals(rebuiltAt);
    }
}
