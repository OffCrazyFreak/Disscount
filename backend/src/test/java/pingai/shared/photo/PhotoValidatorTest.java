package pingai.shared.photo;

import pingai.shared.errors.BadRequestException;
import pingai.shared.errors.ServiceUnavailableException;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Arrays;

import static pingai.shared.photo.TestImages.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PhotoValidatorTest {

    private final PhotoValidator validator = new PhotoValidator(new PhotoDecodeLimiter());

    // webp-imageio registers the reader through ImageIO's service lookup; without it every WebP upload is a 400.
    @Test
    void aWebpReaderIsRegistered() {
        assertThat(ImageIO.getImageReadersByMIMEType("image/webp").hasNext()).isTrue();
    }

    @Test
    void decodesWebpAndStoresItAsJpeg() throws IOException {
        ValidatedPhoto photo = validator.validate(webp(640, 480));

        assertThat(photo.contentType()).isEqualTo("image/jpeg");
        assertThat(photo.extension()).isEqualTo("jpg");
        assertThat(photo.width()).isEqualTo(640);
        assertThat(photo.height()).isEqualTo(480);
        BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(photo.bytes()));
        assertThat(decoded.getWidth()).isEqualTo(640);
        assertThat(decoded.getHeight()).isEqualTo(480);
    }

    @Test
    void acceptsJpegAndReencodesIt() throws IOException {
        ValidatedPhoto photo = validator.validate(jpeg(300, 200));

        assertThat(photo.contentType()).isEqualTo("image/jpeg");
        assertThat(photo.extension()).isEqualTo("jpg");
        BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(photo.bytes()));
        assertThat(decoded.getWidth()).isEqualTo(300);
        assertThat(decoded.getHeight()).isEqualTo(200);
    }

    @Test
    void stripsWebpMetadataChunks() {
        byte[] withMetadata = riff(
                vp8x(64, 64, 0x2C),
                chunk("ICCP", "secret-icc".getBytes(StandardCharsets.US_ASCII)),
                decodableVp8(64, 64),
                chunk("EXIF", "secret-gps".getBytes(StandardCharsets.US_ASCII)),
                chunk("XMP ", "secret-xmp".getBytes(StandardCharsets.US_ASCII)));

        ValidatedPhoto photo = validator.validate(withMetadata);

        assertThat(photo.contentType()).isEqualTo("image/jpeg");
        assertThat(contains(photo.bytes(), "secret-")).isFalse();
        assertThat(contains(photo.bytes(), "EXIF")).isFalse();
        assertThat(contains(photo.bytes(), "ICCP")).isFalse();
        assertThat(validator.validate(photo.bytes()).width()).isEqualTo(64);
    }

    @Test
    void paintsTransparentWebpOnWhite() throws IOException {
        byte[] transparent = transparentWebp(32, 32);
        assertThat(contains(transparent, "ALPH")).isTrue();

        ValidatedPhoto photo = validator.validate(transparent);

        BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(photo.bytes()));
        assertThat(decoded.getRGB(16, 16) & 0xFFFFFF).isGreaterThan(0xF0F0F0);
    }

    @Test
    void aDetailedWebpThatNoJpegQualityFitsIsStoredAtThreeQuartersOfItsSize() throws IOException {
        byte[] detailed = noisyWebp(1400, 1400, 0f);
        BufferedImage pixels = ImageIO.read(new ByteArrayInputStream(detailed));
        assertThat(detailed.length).isLessThan(PhotoValidator.MAX_BYTES);
        assertThat(JpegSanitizer.smallestUpTo(pixels, PhotoValidator.MAX_BYTES)).hasSizeGreaterThan(PhotoValidator.MAX_BYTES);

        ValidatedPhoto photo = validator.validate(detailed);

        assertThat(photo.bytes().length).isLessThanOrEqualTo(PhotoValidator.MAX_BYTES);
        assertThat(photo.width()).isEqualTo(1050);
        assertThat(photo.height()).isEqualTo(1050);
        assertThat(ImageIO.read(new ByteArrayInputStream(photo.bytes())).getWidth()).isEqualTo(1050);
    }

    @Test
    void rejectsWebpWhoseBitstreamDoesNotDecode() {
        assertRejected(riff(vp8(64, 64)));
        assertRejected(riff(vp8x(64, 64, 0x10), chunk("ALPH", new byte[]{1, 2, 3, 4}), vp8(64, 64)));
    }

    @Test
    void refusesWithA503WhenNoDecodePermitFreesUp() {
        PhotoValidator busy = new PhotoValidator(new PhotoDecodeLimiter(0, Duration.ZERO));

        assertThatThrownBy(() -> busy.validate(jpeg(32, 32)))
                .isInstanceOf(ServiceUnavailableException.class)
                .hasMessage("error.cardPhoto.busy");
        // The format is sniffed before a permit is taken, so a wrong file still gets its own answer.
        assertThatThrownBy(() -> busy.validate(png(10, 10))).isInstanceOf(BadRequestException.class);
    }

    @Test
    void neverStoresAJpegBiggerThanTheUpload() throws IOException {
        byte[] upload = noisyJpeg(600, 0.6f);

        ValidatedPhoto photo = validator.validate(upload);

        assertThat(photo.bytes().length).isLessThanOrEqualTo(upload.length);
    }

    @Test
    void stripsJpegMetadata() {
        byte[] withExif = jpegWithApp1(jpeg(32, 32), "secret-gps");
        assertThat(contains(withExif, "secret-gps")).isTrue();

        ValidatedPhoto photo = validator.validate(withExif);

        assertThat(contains(photo.bytes(), "secret-gps")).isFalse();
        assertThat(contains(photo.bytes(), "Exif")).isFalse();
    }

    @Test
    void refusesAJpegWithTooManyScansBeforeDecodingIt() {
        assertRejected(withScanMarkers(jpeg(32, 32), JpegSanitizer.MAX_SCANS + 1));
    }

    @Test
    void acceptsAsManyScansAsAPhotoAndItsThumbnailHave() {
        assertThat(validator.validate(withScanMarkers(jpeg(32, 32), 20)).contentType()).isEqualTo("image/jpeg");
    }

    // In a metadata segment, so the picture itself stays readable and only the count can refuse it.
    private static byte[] withScanMarkers(byte[] jpeg, int count) {
        return jpegWithApp1(jpeg, "\u00FF\u00DA".repeat(count));
    }

    @Test
    void rejectsPng() {
        assertRejected(png(10, 10));
    }

    @Test
    void rejectsSvg() {
        assertRejected("<svg xmlns=\"http://www.w3.org/2000/svg\"/>".getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void rejectsTruncatedJpeg() {
        byte[] jpeg = jpeg(200, 200);
        assertRejected(Arrays.copyOf(jpeg, jpeg.length / 3));
    }

    @Test
    void rejectsTruncatedWebp() {
        byte[] webp = webp(100, 100);
        assertRejected(Arrays.copyOf(webp, webp.length - 4));
    }

    @Test
    void rejectsEmpty() {
        assertRejected(new byte[0]);
    }

    @Test
    void rejectsOversizedFile() {
        byte[] big = new byte[PhotoValidator.MAX_BYTES + 1];
        System.arraycopy(webp(10, 10), 0, big, 0, 20);
        assertRejected(big);
    }

    @Test
    void rejectsOversizedDimensionsInWebpBeforeDecoding() {
        assertThatThrownBy(() -> validator.validate(riff(vp8(2049, 100))))
                .isInstanceOf(BadRequestException.class)
                .hasMessage("error.cardPhoto.dimensions");
        assertThatThrownBy(() -> validator.validate(riff(vp8(100, 2049))))
                .isInstanceOf(BadRequestException.class)
                .hasMessage("error.cardPhoto.dimensions");
    }

    @Test
    void rejectsOversizedDimensionsInJpegBeforeDecoding() {
        assertRejected(jpeg(2100, 8));
    }

    @Test
    void acceptsMaximumDimensions() {
        assertThat(validator.validate(webp(2048, 2048)).width()).isEqualTo(2048);
    }

    @Test
    void rejectsAnimatedWebp() {
        assertRejected(riff(vp8x(64, 64, 0x02), chunk("ANIM", new byte[6]), chunk("ANMF", new byte[16])));
    }

    @Test
    void rejectsWrongRiffSize() {
        assertRejected(riff(8, vp8(64, 64)));
        assertRejected(riff(-2, vp8(64, 64)));
    }

    @Test
    void rejectsUnknownFirstChunk() {
        assertRejected(riff(chunk("JUNK", new byte[4]), vp8(64, 64)));
    }

    @Test
    void rejectsCanvasThatDisagreesWithTheBitstream() {
        assertRejected(riff(vp8x(4000, 4000, 0), vp8(64, 64)));
    }

    @Test
    void rejectsRiffThatIsNotWebp() {
        byte[] wave = webp(64, 64);
        wave[8] = 'W';
        wave[9] = 'A';
        wave[10] = 'V';
        wave[11] = 'E';
        assertRejected(wave);
    }

    @Test
    void rejectsAlphaWithoutVp8xAfterTheFrameOrRepeated() {
        byte[] alpha = chunk("ALPH", new byte[]{1, 2, 3, 4});

        assertRejected(riff(vp8(64, 64), alpha));
        assertRejected(riff(vp8x(64, 64, 0x10), vp8(64, 64), alpha));
        assertRejected(riff(vp8x(64, 64, 0x10), alpha, alpha, vp8(64, 64)));
        assertRejected(riff(vp8x(64, 64, 0x10), alpha, vp8l(64, 64)));
    }

    private static byte[] vp8l(int width, int height) {
        long bits = (width - 1) | ((long) (height - 1) << 14);
        return chunk("VP8L", new byte[]{0x2F, (byte) bits, (byte) (bits >> 8), (byte) (bits >> 16), (byte) (bits >> 24)});
    }

    private void assertRejected(byte[] data) {
        assertThatThrownBy(() -> validator.validate(data)).isInstanceOf(BadRequestException.class);
    }

    private static byte[] noisyJpeg(int side, float quality) throws IOException {
        BufferedImage image = new BufferedImage(side, side, BufferedImage.TYPE_INT_RGB);
        java.util.Random random = new java.util.Random(7);
        for (int y = 0; y < side; y++) {
            for (int x = 0; x < side; x++) image.setRGB(x, y, random.nextInt(0x1000000));
        }
        javax.imageio.ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        javax.imageio.ImageWriteParam param = writer.getDefaultWriteParam();
        param.setCompressionMode(javax.imageio.ImageWriteParam.MODE_EXPLICIT);
        param.setCompressionQuality(quality);
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        try (var output = new javax.imageio.stream.MemoryCacheImageOutputStream(out)) {
            writer.setOutput(output);
            writer.write(null, new javax.imageio.IIOImage(image, null, null), param);
        } finally {
            writer.dispose();
        }
        return out.toByteArray();
    }
}
