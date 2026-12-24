package pingai.notification;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import pingai.notification.BellDto.PriceDropDto;
import pingai.notification.BellDto.ShopPriceDto;
import pingai.notification.BellDto.WatchedPriceDto;
import pingai.notification.SeenRequest.ShownNews;
import pingai.shared.Timestamps;

/** Reads what the price worker keeps in app.notification and app.watch_state (docs/WATCHLIST.md section 7). */
@Service
class BellService {

    // Live watches by the product's main key, as the worker files its rows.
    private static final String WATCHES = """
            with watches as (
                select distinct w.product_api_id, coalesce(l.product_key, w.product_api_id) as product_key
                from app.watchlist_item w
                left join catalogue.current_link l on l.member_key = w.product_api_id
                where w.user_id = ? and w.deleted_at is null)
            """;

    // Joined to the live watches, so a removed one leaves the bell before the worker closes its row.
    private static final String PRICE_DROPS = WATCHES + """
            select n.id, n.data, n.news_at is not null and n.seen_at is null as is_new, n.news_at,
                   array_agg(w.product_api_id order by w.product_api_id) as product_api_ids
            from app.notification n
            join watches w on w.product_key = n.subject
            where n.user_id = ? and n.kind = 'PRICE_DROP' and n.ended_at is null
            group by n.id
            order by n.created_at desc, n.id
            """;

    private static final String WATCHED_PRICES = WATCHES + """
            select w.product_api_id, s.best_cents, s.lowest_cents, s.usual_cents
            from watches w
            join app.watch_state s on s.user_id = ? and s.product_key = w.product_key
            order by w.product_api_id
            """;

    private static final String MARK_SEEN = """
            update app.notification n set seen_at = ?
            from unnest(?::uuid[], ?::timestamp[]) as shown(id, news_at)
            where n.user_id = ? and n.id = shown.id and n.news_at = shown.news_at and n.seen_at is null
            """;

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    BellService(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public BellDto bellOf(UUID userId) {
        return new BellDto(
                jdbc.query(PRICE_DROPS, this::priceDrop, userId, userId),
                jdbc.query(WATCHED_PRICES, BellService::watchedPrice, userId, userId));
    }

    @Transactional
    public void markSeen(UUID userId, List<ShownNews> news) {
        jdbc.update(MARK_SEEN, Timestamps.nowUtc(),
                news.stream().map(ShownNews::id).toArray(UUID[]::new),
                news.stream().map(shown -> shown.newsAt().toString()).toArray(String[]::new),
                userId);
    }

    private PriceDropDto priceDrop(ResultSet row, int index) throws SQLException {
        StoredOffer offer = json.readValue(row.getString("data"), StoredOffer.class);

        return new PriceDropDto(
                row.getObject("id", UUID.class),
                Arrays.asList((String[]) row.getArray("product_api_ids").getArray()),
                offer.name(), offer.sizeAmount(), offer.sizeUnit(), offer.usualCents(), offer.shops(),
                row.getBoolean("is_new"),
                row.getObject("news_at", LocalDateTime.class));
    }

    private static WatchedPriceDto watchedPrice(ResultSet row, int index) throws SQLException {
        return new WatchedPriceDto(
                row.getString("product_api_id"),
                row.getObject("best_cents", Integer.class),
                row.getObject("lowest_cents", Integer.class),
                row.getObject("usual_cents", Integer.class));
    }

    /** The data of a PRICE_DROP row, as worker/src/alerts/write-notifications.ts writes it. */
    private record StoredOffer(String name, BigDecimal sizeAmount, String sizeUnit, int usualCents, List<ShopPriceDto> shops) {
    }
}
