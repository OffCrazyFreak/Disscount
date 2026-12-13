package pingai.price.stores;

import java.util.List;

import pingai.price.ImportedVersion;
import pingai.price.stores.StoreDtos.DirectoryStoreDto;
import pingai.price.stores.StoreDtos.StoreDirectoryDto;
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

    private final JdbcTemplate jdbc;

    StoreDirectoryService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    StoreDirectoryDto directory() {
        var meta = ImportedVersion.read(jdbc);
        List<DirectoryStoreDto> stores = jdbc.query(STORES, (rs, row) -> new DirectoryStoreDto(
                rs.getString("chain"), rs.getString("code"), rs.getString("type"), rs.getString("address"),
                rs.getString("city"), rs.getString("zipcode"), rs.getString("phone"),
                rs.getObject("lat", Double.class), rs.getObject("lon", Double.class), rs.getString("pin_source")));

        return new StoreDirectoryDto(stores, meta);
    }
}
