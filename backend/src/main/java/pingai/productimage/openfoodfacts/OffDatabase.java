package pingai.productimage.openfoodfacts;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

/** Open Food Facts and its sister databases, in the order one wins when several hold the same barcode. */
public enum OffDatabase {
    FOOD("openfoodfacts"),
    BEAUTY("openbeautyfacts"),
    PRODUCTS("openproductsfacts"),
    PET_FOOD("openpetfoodfacts");

    private final String domain;

    OffDatabase(String domain) {
        this.domain = domain;
    }

    String imageBase() {
        return "https://images." + domain + ".org/images/products/";
    }

    String exportUrl() {
        return "https://static." + domain + ".org/data/en." + domain + ".org.products.csv.gz";
    }

    // FOOD is stored as null, which every row from before the sister databases already holds.
    @Converter
    public static class Column implements AttributeConverter<OffDatabase, String> {
        @Override
        public String convertToDatabaseColumn(OffDatabase database) {
            return database == null || database == FOOD ? null : database.name();
        }

        @Override
        public OffDatabase convertToEntityAttribute(String value) {
            return value == null ? FOOD : OffDatabase.valueOf(value);
        }
    }
}
