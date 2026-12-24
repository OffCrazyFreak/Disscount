package pingai.price.chains;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.List;

import pingai.price.ImportedVersion;
import pingai.price.PriceDtos.PriceMetaDto;
import pingai.price.chains.ChainDtos.ChainFreshnessDto;
import pingai.price.chains.ChainDtos.ChainSummaryDto;
import pingai.price.chains.ChainDtos.ChainsDto;
import pingai.price.chains.ChainDtos.FreshnessDto;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Reads the counts the worker keeps with every imported day, so no store price is ever counted for them. */
@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
class ChainService {

    // As in the worker's price-freshness.ts, which sends the alert.
    static final int STALE_AFTER_DAYS = 2;

    // A chain that left cijene.dev keeps its last prices, but its age says nothing about our service.
    static final int GONE_AFTER_DAYS = 30;

    private static final ZoneId ZAGREB = ZoneId.of("Europe/Zagreb");

    private static final String NEWEST_DAYS = """
            select distinct on (c.code) c.code, d.data_date, d.price_rows, d.stores, d.archive_updated
            from prices.chain_day d
            join prices.chain c on c.id = d.chain_id
            where d.price_rows > 0
            order by c.code, d.data_date desc
            """;

    private final JdbcTemplate jdbc;

    private final Clock clock = Clock.system(ZAGREB);

    ChainService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    ChainsDto chains() {
        PriceMetaDto meta = ImportedVersion.read(jdbc);

        return new ChainsDto(newestDays(), meta);
    }

    FreshnessDto freshness() {
        ImportedVersion.read(jdbc);

        LocalDate today = LocalDate.now(clock);
        List<ChainFreshnessDto> chains = newestDays().stream()
                .filter(chain -> chain.priceDate().isAfter(today.minusDays(GONE_AFTER_DAYS)))
                .map(chain -> new ChainFreshnessDto(chain.chain(), chain.priceDate(), isStale(chain.priceDate(), today)))
                .toList();
        LocalDate newest = chains.stream().map(ChainFreshnessDto::priceDate).max(LocalDate::compareTo).orElse(null);
        boolean ok = newest != null && !isStale(newest, today);

        return new FreshnessDto(ok ? "ok" : "stale", newest, chains);
    }

    private static boolean isStale(LocalDate priceDate, LocalDate today) {
        return !priceDate.isAfter(today.minusDays(STALE_AFTER_DAYS));
    }

    private List<ChainSummaryDto> newestDays() {
        return jdbc.query(NEWEST_DAYS, (rs, row) -> new ChainSummaryDto(rs.getString("code"),
                rs.getObject("data_date", LocalDate.class), rs.getInt("price_rows"), rs.getInt("stores"),
                rs.getObject("archive_updated", OffsetDateTime.class).toInstant()));
    }
}
