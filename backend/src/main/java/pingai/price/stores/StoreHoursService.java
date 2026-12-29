package pingai.price.stores;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.List;

import pingai.price.stores.StoreDtos.DatedRangesDto;
import pingai.price.stores.StoreDtos.HoursOverlayDto;
import pingai.price.stores.StoreDtos.StoreHoursRowDto;
import pingai.price.stores.StoreDtos.StoreHoursRowsDto;
import pingai.price.stores.StoreDtos.TimeRangeDto;
import pingai.shared.errors.ServiceUnavailableException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/** Every store's opening hours as the worker crawled them, for the web app's map and store pages. */
@Service
class StoreHoursService {

    // A page the link check found gone (404 or 410) is left out, so the web app links the chain's finder instead.
    private static final String STORES = """
            select chain_code, store_code, weekly, exceptions, sundays, source, verified_at,
                   case when link_status = 'broken' then null else check_url end as check_url
            from prices.store_hours
            order by chain_code, store_code
            """;

    // The worker deletes announcements a week past, so this stays a few weeks long.
    private static final String OVERLAYS = """
            select chain_code, store_code, date, ranges, source, verified_at
            from prices.store_hours_overlay
            order by chain_code, store_code, date
            """;

    // Read before the rows, so a crawl that finishes in between cannot label older rows complete.
    private static final String COMPLETE = """
            select exists (select 1 from prices.store_hours_job
                           where job = 'template' and finished_at is not null and last_error is null)
            """;

    // The worker writes it every half hour from 09:00 to 23:30; one older than two days no longer covers the days ahead.
    private static final String COMPACT = """
            select body, complete from prices.store_hours_compact where built_at > now() - interval '2 days'
            """;

    private static final TypeReference<List<List<TimeRangeDto>>> WEEK = new TypeReference<>() {};

    private static final TypeReference<List<DatedRangesDto>> DATED = new TypeReference<>() {};

    private static final TypeReference<List<TimeRangeDto>> RANGES = new TypeReference<>() {};

    private final JdbcTemplate jdbc;

    private final ObjectMapper json;

    StoreHoursService(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    StoreHoursRowsDto hours() {
        boolean finished = Boolean.TRUE.equals(jdbc.queryForObject(COMPLETE, Boolean.class));
        List<StoreHoursRowDto> stores = jdbc.query(STORES, this::store);
        List<HoursOverlayDto> overlays = jdbc.query(OVERLAYS, this::overlay);

        return new StoreHoursRowsDto(stores, overlays, finished && !stores.isEmpty());
    }

    /** The answer as the worker wrote it; 503 while there is none, so the web app builds it from the rows. */
    CompactHours compact() {
        return jdbc.query(COMPACT, (rs, row) -> new CompactHours(rs.getString("body"), rs.getBoolean("complete")))
                .stream().findFirst().orElseThrow(() -> new ServiceUnavailableException("error.price.notImported"));
    }

    record CompactHours(String json, boolean complete) {}

    private StoreHoursRowDto store(ResultSet rs, int row) throws SQLException {
        return new StoreHoursRowDto(rs.getString("chain_code"), rs.getString("store_code"),
                json.readValue(rs.getString("weekly"), WEEK), json.readValue(rs.getString("exceptions"), DATED),
                rs.getString("sundays"), rs.getString("source"), rs.getString("check_url"),
                rs.getTimestamp("verified_at").toInstant());
    }

    private HoursOverlayDto overlay(ResultSet rs, int row) throws SQLException {
        return new HoursOverlayDto(rs.getString("chain_code"), rs.getString("store_code"),
                rs.getObject("date", LocalDate.class), json.readValue(rs.getString("ranges"), RANGES),
                rs.getString("source"), rs.getTimestamp("verified_at").toInstant());
    }
}
