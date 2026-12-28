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

    static final String READY_AT = """
            with newest as (
                select to_char(data_date, 'YYYY-MM-DD') || '|' ||
                       to_char(updated at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as version
                from prices.archive_version order by data_date desc, updated desc limit 1
            )
            select greatest(s.filled_at, (select max(imported_at) from prices.archive_version))
            from prices.price_group_state s join newest using (version)
            """;

    /** A repair can refill the same archive without advancing its import time. */
    public Optional<LocalDateTime> readyForListingAt() {
        return Optional.ofNullable(jdbc.queryForObject(
                "select (" + READY_AT + ") at time zone 'UTC'", LocalDateTime.class));
    }

    /** Reads every current price, about 7 seconds on dev (2026-12-28), so call it from the import job and never from a request. */
    public Set<String> keys() {
        // Longer than the app's 30 s query limit, which a cold or busy database could reach; only for this transaction.
        jdbc.execute("set local statement_timeout = '5min'");

        Set<String> keys = new HashSet<>();
        jdbc.query("""
                select distinct p.key
                from prices.price_group g
                join prices.chain_product cp on cp.id = g.chain_product_id
                join prices.product p on p.id = cp.product_id
                """, (RowCallbackHandler) row -> keys.add(row.getString(1)));
        // The caller's transaction goes on to write, which keeps the usual limit.
        jdbc.execute("set local statement_timeout to default");

        return keys;
    }
}
