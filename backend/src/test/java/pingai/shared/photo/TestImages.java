package pingai.shared.photo;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

import com.luciad.imageio.webp.CompressionType;
import com.luciad.imageio.webp.WebPWriteParam;

/** Builds image bytes in code so no binary fixtures live in the repo. */
public final class TestImages {

    private TestImages() {}

    public static byte[] jpeg(int width, int height) {
        try {
            BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            ImageIO.write(image, "jpg", out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    public static byte[] png(int width, int height) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png", out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    /** A progressive JPEG whose last scan is repeated, each of which makes the decoder redraw the whole picture. */
    public static byte[] jpegWithRepeatedScans(int side, int repeats) {
        ByteArrayOutputStream encoded = new ByteArrayOutputStream();
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ImageWriteParam progressive = writer.getDefaultWriteParam();
        progressive.setProgressiveMode(ImageWriteParam.MODE_DEFAULT);

        try (MemoryCacheImageOutputStream output = new MemoryCacheImageOutputStream(encoded)) {
            writer.setOutput(output);
            writer.write(null, new IIOImage(new BufferedImage(side, side, BufferedImage.TYPE_INT_RGB), null, null), progressive);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        } finally {
            writer.dispose();
        }

        byte[] jpeg = encoded.toByteArray();
        int end = jpeg.length - 2;
        int lastScan = end;
        while ((jpeg[lastScan] & 0xFF) != 0xFF || (jpeg[lastScan + 1] & 0xFF) != 0xDA) lastScan--;

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(jpeg, 0, end);
        for (int i = 0; i < repeats; i++) out.write(jpeg, lastScan, end - lastScan);
        out.write(jpeg, end, 2);
        return out.toByteArray();
    }

    /** Inserts an APP1 (EXIF style) segment straight after the SOI marker. */
    public static byte[] jpegWithApp1(byte[] jpeg, String marker) {
        byte[] payload = ("Exif\0\0" + marker).getBytes(StandardCharsets.ISO_8859_1);
        int length = payload.length + 2;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(jpeg, 0, 2);
        out.write(0xFF);
        out.write(0xE1);
        out.write(length >> 8);
        out.write(length & 0xFF);
        out.writeBytes(payload);
        out.write(jpeg, 2, jpeg.length - 2);
        return out.toByteArray();
    }

    /** A lossy "VP8 " chunk with a valid frame header and no real bitstream, which only the decoder refuses. */
    public static byte[] vp8(int width, int height) {
        byte[] p = new byte[10];
        p[3] = (byte) 0x9D;
        p[4] = 0x01;
        p[5] = 0x2A;
        p[6] = (byte) width;
        p[7] = (byte) (width >> 8);
        p[8] = (byte) height;
        p[9] = (byte) (height >> 8);
        return chunk("VP8 ", p);
    }

    public static byte[] vp8x(int width, int height, int flags) {
        byte[] p = new byte[10];
        p[0] = (byte) flags;
        p[4] = (byte) (width - 1);
        p[5] = (byte) ((width - 1) >> 8);
        p[6] = (byte) ((width - 1) >> 16);
        p[7] = (byte) (height - 1);
        p[8] = (byte) ((height - 1) >> 8);
        p[9] = (byte) ((height - 1) >> 16);
        return chunk("VP8X", p);
    }

    public static byte[] chunk(String id, byte[] payload) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(id.getBytes(StandardCharsets.US_ASCII));
        out.write(payload.length);
        out.write(payload.length >> 8);
        out.write(payload.length >> 16);
        out.write(payload.length >> 24);
        out.writeBytes(payload);
        if (payload.length % 2 == 1) out.write(0);
        return out.toByteArray();
    }

    public static byte[] riff(byte[]... chunks) {
        return riff(0, chunks);
    }

    /** {@code sizeError} is added to the correct RIFF size to build a lying header. */
    public static byte[] riff(int sizeError, byte[]... chunks) {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        for (byte[] c : chunks) body.writeBytes(c);
        int size = body.size() + 4 + sizeError;

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes("RIFF".getBytes(StandardCharsets.US_ASCII));
        out.write(size);
        out.write(size >> 8);
        out.write(size >> 16);
        out.write(size >> 24);
        out.writeBytes("WEBP".getBytes(StandardCharsets.US_ASCII));
        out.writeBytes(body.toByteArray());
        return out.toByteArray();
    }

    /** A real lossy WebP that libwebp decodes. */
    public static byte[] webp(int width, int height) {
        return encodeWebp(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB));
    }

    /** A real lossy WebP of a fully transparent frame, so it carries a VP8X header and an ALPH chunk. */
    public static byte[] transparentWebp(int width, int height) {
        return encodeWebp(new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB));
    }

    /** The "VP8 " chunk of a real WebP, to wrap in a hand-built container. */
    public static byte[] decodableVp8(int width, int height) {
        byte[] webp = webp(width, height);
        if (!new String(webp, 12, 4, StandardCharsets.US_ASCII).equals("VP8 ")) {
            throw new IllegalStateException("Expected a simple lossy WebP");
        }
        return Arrays.copyOfRange(webp, 12, webp.length);
    }

    /** Random pixels, the hardest case for every encoder, as a lossy WebP at the given quality. */
    public static byte[] noisyWebp(int width, int height, float quality) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        java.util.Random random = new java.util.Random(7);
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) image.setRGB(x, y, random.nextInt(0x1000000));
        }
        return encodeWebp(image, quality);
    }

    private static byte[] encodeWebp(BufferedImage image) {
        return encodeWebp(image, 0.8f);
    }

    private static byte[] encodeWebp(BufferedImage image, float quality) {
        ImageWriter writer = ImageIO.getImageWritersByMIMEType("image/webp").next();
        try {
            WebPWriteParam param = (WebPWriteParam) writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionType(CompressionType.Lossy);
            param.setCompressionQuality(quality);

            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (MemoryCacheImageOutputStream output = new MemoryCacheImageOutputStream(out)) {
                writer.setOutput(output);
                writer.write(null, new IIOImage(image, null, null), param);
            }
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        } finally {
            writer.dispose();
        }
    }

    public static boolean contains(byte[] haystack, String needle) {
        return new String(haystack, StandardCharsets.ISO_8859_1).contains(needle);
    }
}
