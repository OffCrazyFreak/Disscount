package pingai.price;

import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.Optional;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Which products the lists may link to: those {@link ProductLookup#product} finds a current price for. */
@Component
@Transactional(readOnly = true)
public class PricedProducts {

    private final JdbcTemplate jdbc;

    PricedProducts(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** When the worker last imported prices, in UTC; empty before its first import. */
    public Optional<LocalDateTime> lastImportedAt() {
        return Optional.ofNullable(jdbc.queryForObject(
                "select max(imported_at) at time zone 'UTC' from prices.archive_version", LocalDateTime.class));
    }

    /** Reads every current price, about 20 seconds on dev, so call it from the import job and never from a request. */
    public Set<String> keys() {
        // Longer than the app's 30 s query limit, which this one comes close to; only for this transaction.
        jdbc.execute("set local statement_timeout = '5min'");

        Set<String> keys = new HashSet<>();
        jdbc.query("""
                select distinct p.key
                from prices.current_price a
                join prices.chain_product cp on cp.id = a.chain_product_id
                join prices.product p on p.id = cp.product_id
                where a.available is distinct from false
                """, (RowCallbackHandler) row -> keys.add(row.getString(1)));
        // The caller's transaction goes on to write, which keeps the usual limit.
        jdbc.execute("set local statement_timeout to default");

        return keys;
    }
}
