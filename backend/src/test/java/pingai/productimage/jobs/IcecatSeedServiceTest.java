package pingai.productimage.jobs;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Set;
import java.util.zip.GZIPOutputStream;

import org.junit.jupiter.api.Test;

import pingai.productimage.icecat.IcecatIndexReader;
import pingai.productimage.icecat.IcecatIndexReader.Photo;

import static org.junit.jupiter.api.Assertions.assertEquals;

class IcecatSeedServiceTest {

    private static final String HEADER = "product_id\tean_upc\thigh_pic\tLimited\n";
    private static final String PICTURE = "https://images.icecat.biz/img/gallery/abc.jpg";

    @Test
    void readsOpenSheetsForCarriedBarcodesOnly() throws Exception {
        String rows = "1\t0777785507870;5705965480557\t" + PICTURE + "\tNo\n"
                + "2\t4008429000000\t" + PICTURE + "\tYes\n"
                + "3\t3850102101017\thttps://evil.example.org/a.jpg\tNo\n"
                + "4\t3850108000000\t\tNo\n";
        Set<String> carried = Set.of("777785507870", "4008429000000", "3850102101017", "3850108000000");

        Map<String, Photo> photos = IcecatIndexReader.read(gzip(HEADER + rows), carried);

        assertEquals(Map.of("777785507870", new Photo("1", PICTURE)), photos);
    }

    private static InputStream gzip(String text) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (GZIPOutputStream gzip = new GZIPOutputStream(bytes)) {
            gzip.write(text.getBytes(StandardCharsets.UTF_8));
        }
        return new ByteArrayInputStream(bytes.toByteArray());
    }
}
