package pingai.price;

import org.springframework.jdbc.core.JdbcTemplate;
import pingai.price.PriceDtos.SearchVersionDto;

/** The worker's last rebuild of the search data, which every cached price answer is tied to. */
public final class SearchRebuild {

    private SearchRebuild() {}

    /**
     * When it ran, or "none", and whether it prepared the results after the newest import and the newest change of
     * product links or taxonomy. One statement, so a rebuild finishing meanwhile cannot vouch for the one before it.
     */
    public static SearchVersionDto read(JdbcTemplate jdbc) {
        return jdbc.queryForObject(
                """
                select coalesce(max(rebuilt_at)::text, 'none') as rebuilt_at,
                       coalesce(max(rebuilt_at) filter (where results_prepared)
                           >= greatest((select max(imported_at) from prices.archive_version),
                                       (select filled_at from prices.price_group_state)), false) as current
                from prices.search_state
                """,
                (row, n) -> new SearchVersionDto(row.getString("rebuilt_at"), row.getBoolean("current")));
    }

    /** A restore empties prices, this table included, so it is "none" until the worker's next rebuild. */
    public static String version(JdbcTemplate jdbc) {
        return read(jdbc).rebuiltAt();
    }
}
