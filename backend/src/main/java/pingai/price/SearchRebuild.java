package pingai.price;

import java.util.Objects;

import org.springframework.jdbc.core.JdbcTemplate;

/** The worker's last rebuild of the search data, which every cached price answer is tied to. */
public final class SearchRebuild {

    private SearchRebuild() {}

    /** When it ran, or "none". A restore empties prices, this table included, until the worker's next rebuild. */
    public static String version(JdbcTemplate jdbc) {
        return jdbc.queryForList("select max(rebuilt_at)::text from prices.search_state", String.class)
                .stream().filter(Objects::nonNull).findFirst().orElse("none");
    }

    /** Whether it prepared the results after the newest import and the newest change of product links or taxonomy. */
    public static boolean isCurrent(JdbcTemplate jdbc) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                """
                select coalesce((select max(rebuilt_at) from prices.search_state where results_prepared)
                    >= (select max(imported_at) from prices.archive_version), false)
                """, Boolean.class));
    }
}
