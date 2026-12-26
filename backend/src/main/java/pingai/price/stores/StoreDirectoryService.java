package pingai.price.stores;

import java.time.LocalDate;
import java.util.List;

import pingai.price.ImportedVersion;
import pingai.price.stores.StoreDtos.DirectoryStoreDto;
import pingai.price.stores.StoreDtos.StoreDirectoryDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Every store in the price files with its pin, for the map, the chain pages and the sitemap. */
@Service
class StoreDirectoryService {

    private static final String STORES = """
            select c.code as chain, s.code, s.type, s.address, s.city, s.zipcode, s.phone, s.lat, s.lon, s.pin_source
            from prices.store s
            join prices.chain c on c.id = s.chain_id
            order by c.code, s.code
            """;

    private static final String DGU_DATE = "select data_date from prices.store_source where source = 'dgu'";

    private static final Logger log = LoggerFactory.getLogger(StoreDirectoryService.class);

    private final JdbcTemplate jdbc;

    StoreDirectoryService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    StoreDirectoryDto directory() {
        var meta = ImportedVersion.read(jdbc);
        List<DirectoryStoreDto> stores = jdbc.query(STORES, (rs, row) -> new DirectoryStoreDto(
                rs.getString("chain"), rs.getString("code"), rs.getString("type"), withoutTrailer(rs.getString("address")),
                rs.getString("city"), rs.getString("zipcode"), rs.getString("phone"),
                rs.getObject("lat", Double.class), rs.getObject("lon", Double.class), rs.getString("pin_source")));

        return new StoreDirectoryDto(stores, meta, dguDate());
    }

    /** Some chains append a postcode and town or a store code and chain, which would otherwise read as the house number. */
    static String withoutTrailer(String address) {
        if (address == null) return null;

        // (?U) counts a non-breaking space, which some price files hold, as a space.
        return address.replaceFirst("(?U),\\s*\\d{5}\\s+.*$", "").replaceFirst("(?U)\\s+\\d{4,6}\\s+\\p{L}+$", "")
                .replaceAll("(?U)^\\s+|\\s+$", "");
    }

    // Only the map credit shows it, so a failed read leaves the credit undated instead of failing the store list.
    private LocalDate dguDate() {
        try {
            return jdbc.query(DGU_DATE, (rs, row) -> rs.getObject("data_date", LocalDate.class))
                    .stream().findFirst().orElse(null);
        } catch (DataAccessException e) {
            log.warn("DGU register date not read", e);
            return null;
        }
    }
}
