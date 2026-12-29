package pingai.price;

import java.util.List;

import pingai.price.PriceDtos.PriceMetaDto;
import pingai.shared.errors.ServiceUnavailableException;
import org.springframework.jdbc.core.JdbcTemplate;

/** The newest archive version the worker imported, which every price answer names. */
public final class ImportedVersion {

    private ImportedVersion() {}

    /** Read in the same repeatable-read transaction as the offers, including a search falling back to live prices. */
    public static PriceMetaDto readGrouped(JdbcTemplate jdbc) {
        PriceMetaDto version = read(jdbc);
        if (!Boolean.TRUE.equals(jdbc.queryForObject("select exists (" + PricedProducts.READY_AT + ")", Boolean.class))) {
            throw new ServiceUnavailableException("error.price.updating");
        }
        return version;
    }

    /** 503 before the worker's first import, so the Next server keeps asking cijene.dev until this environment has prices. */
    public static PriceMetaDto read(JdbcTemplate jdbc) {
        List<String> versions = jdbc.queryForList("""
                select to_char(data_date, 'YYYY-MM-DD') || '|' || to_char(updated at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
                from prices.archive_version order by data_date desc, updated desc limit 1
                """, String.class);

        if (versions.isEmpty()) throw new ServiceUnavailableException("error.price.notImported");

        return new PriceMetaDto(versions.getFirst());
    }
}
