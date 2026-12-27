package pingai.productimage.icecat;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.GZIPInputStream;

import pingai.shared.CanonicalBarcode;

public final class IcecatIndexReader {

    // Only their image host is ever downloaded from, whatever an index row says.
    private static final String IMAGE_HOST = "https://images.icecat.biz/";
    private static final int MAX_URL = 512;

    private IcecatIndexReader() {}

    /** The photo address per carried barcode. Tab separated without quoting; one row can list many barcodes, and "Limited" sheets are not open. */
    public static Map<String, String> read(InputStream gzipped, Set<String> catalogEans) throws IOException {
        Map<String, String> photos = new HashMap<>();
        try (BufferedReader lines = new BufferedReader(
                new InputStreamReader(new GZIPInputStream(gzipped, 1 << 16), StandardCharsets.UTF_8), 1 << 16)) {
            String header = lines.readLine();
            if (header == null) return photos;

            List<String> names = List.of(header.split("\t", -1));
            int eans = names.indexOf("ean_upc");
            int picture = names.indexOf("high_pic");
            int limited = names.indexOf("Limited");
            if (eans < 0 || picture < 0 || limited < 0) throw new IOException("Unexpected index header");

            int columns = Math.max(eans, Math.max(picture, limited));
            String line;
            while ((line = lines.readLine()) != null) {
                String[] f = line.split("\t", -1);
                if (f.length <= columns || "Yes".equals(f[limited])) continue;
                if (!f[picture].startsWith(IMAGE_HOST) || f[picture].length() > MAX_URL) continue;

                for (String code : f[eans].split(";")) {
                    String ean = CanonicalBarcode.of(code);
                    if (catalogEans.contains(ean)) photos.putIfAbsent(ean, f[picture]);
                }
            }
        }
        return photos;
    }
}
