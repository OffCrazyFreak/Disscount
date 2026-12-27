package pingai.productimage.jobs;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.zip.GZIPOutputStream;

import org.junit.jupiter.api.Test;

import pingai.productimage.HiddenReason;
import pingai.productimage.ImageSource;
import pingai.productimage.ImageStatus;
import pingai.productimage.ProductImage;
import pingai.productimage.ProductImageRepository;
import pingai.productimage.ProductImageSetRepository;

import pingai.productimage.icecat.IcecatIndexReader;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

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

        Map<String, String> photos = IcecatIndexReader.read(gzip(HEADER + rows), carried);

        assertEquals(Map.of("777785507870", PICTURE), photos);
    }

    private final ProductImageRepository images = mock(ProductImageRepository.class);
    private final IcecatSeedService seed = new IcecatSeedService(null, mock(ProductImageSetRepository.class), images, null);

    @Test
    void aPhotoNotCopiedYetFollowsItsNewAddress() {
        ProductImage waiting = existing(ImageStatus.CANDIDATE, null);

        seed.apply("3850108000000", PICTURE);

        assertEquals(PICTURE, waiting.getSourceUrl());
        verify(images).save(waiting);
    }

    @Test
    void aPhotoAnAdminHidStaysHidden() {
        ProductImage hidden = existing(ImageStatus.HIDDEN, HiddenReason.ADMIN);

        seed.apply("3850108000000", PICTURE);

        assertEquals(ImageStatus.HIDDEN, hidden.getStatus());
        verify(images, never()).save(any());
    }

    private ProductImage existing(ImageStatus status, HiddenReason reason) {
        ProductImage image = ProductImage.builder().ean("3850108000000").source(ImageSource.OPEN_ICECAT)
                .status(status).hiddenReason(reason).sourceUrl("https://images.icecat.biz/old.jpg").build();
        when(images.findByEanAndSourceAndExternalKey("3850108000000", ImageSource.OPEN_ICECAT, "maker"))
                .thenReturn(Optional.of(image));
        when(images.findByEanOrderByCreatedAtAsc("3850108000000")).thenReturn(List.of(image));

        return image;
    }

    private static InputStream gzip(String text) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (GZIPOutputStream gzip = new GZIPOutputStream(bytes)) {
            gzip.write(text.getBytes(StandardCharsets.UTF_8));
        }
        return new ByteArrayInputStream(bytes.toByteArray());
    }
}
