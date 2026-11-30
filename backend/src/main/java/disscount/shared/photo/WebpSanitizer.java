package disscount.shared.photo;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.MemoryCacheImageInputStream;

import disscount.shared.errors.BadRequestException;

/**
 * Walks the RIFF container for the frame size before libwebp decodes anything, then stores a JPEG of the pixels, so
 * metadata and any bitstream a structure check would pass but a decoder would choke on never reach storage.
 */
final class WebpSanitizer {

    // A detailed WebP near the browser's 480 KB budget can stay above the cap as JPEG even at the lowest quality,
    // and a 400 would make the offline queue drop it, so it gets one try at three quarters of its size.
    static final double FALLBACK_SCALE = 0.75;

    private WebpSanitizer() {}

    static ValidatedPhoto sanitize(byte[] data, int maxSide, int maxBytes) {
        int[] size = frameSize(data);
        PhotoValidator.requireDimensions(size[0], size[1], maxSide);

        BufferedImage decoded = decode(data);
        if (decoded.getWidth() != size[0] || decoded.getHeight() != size[1]) throw invalid();

        try {
            // A JPEG of the same pixels is nearly always larger than the WebP, so the bound is the storage cap.
            BufferedImage flat = onWhite(decoded);
            byte[] jpeg = JpegSanitizer.smallestUpTo(flat, maxBytes);
            if (jpeg.length <= maxBytes) {
                return new ValidatedPhoto(jpeg, "image/jpeg", "jpg", flat.getWidth(), flat.getHeight());
            }

            BufferedImage smaller = scaled(flat, FALLBACK_SCALE);
            return new ValidatedPhoto(JpegSanitizer.smallestUpTo(smaller, maxBytes), "image/jpeg", "jpg",
                    smaller.getWidth(), smaller.getHeight());
        } catch (IOException | RuntimeException e) {
            throw invalid();
        }
    }

    private static BufferedImage scaled(BufferedImage image, double scale) {
        int width = Math.max(1, (int) Math.round(image.getWidth() * scale));
        int height = Math.max(1, (int) Math.round(image.getHeight() * scale));

        BufferedImage out = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D canvas = out.createGraphics();
        try {
            canvas.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            canvas.drawImage(image, 0, 0, width, height, null);
        } finally {
            canvas.dispose();
        }
        return out;
    }

    private static BufferedImage decode(byte[] data) {
        Iterator<ImageReader> readers = ImageIO.getImageReadersByMIMEType("image/webp");
        if (!readers.hasNext()) throw invalid();

        ImageReader reader = readers.next();
        try (ImageInputStream input = new MemoryCacheImageInputStream(new ByteArrayInputStream(data))) {
            reader.setInput(input, true, true);
            return reader.read(0);
        } catch (IOException | RuntimeException e) {
            throw invalid();
        } finally {
            reader.dispose();
        }
    }

    // JPEG has no alpha, so a transparent corner turns white instead of black.
    private static BufferedImage onWhite(BufferedImage image) {
        BufferedImage rgb = new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D canvas = rgb.createGraphics();
        try {
            canvas.setColor(Color.WHITE);
            canvas.fillRect(0, 0, rgb.getWidth(), rgb.getHeight());
            canvas.drawImage(image, 0, 0, null);
        } finally {
            canvas.dispose();
        }
        return rgb;
    }

    /** The frame's width and height from its header, refusing animations and malformed containers. */
    private static int[] frameSize(byte[] data) {
        if (data.length < 20 || !fourCc(data, 0).equals("RIFF") || !fourCc(data, 8).equals("WEBP")) {
            throw invalid();
        }
        // Strict equality: a size that disagrees with the file is a truncated or padded upload.
        if (le32(data, 4) + 8L != data.length) {
            throw invalid();
        }

        String first = fourCc(data, 12);
        if (!first.equals("VP8 ") && !first.equals("VP8L") && !first.equals("VP8X")) {
            throw invalid();
        }

        int[] canvas = null;
        int[] image = null;
        boolean alphaSeen = false;
        int pos = 12;

        while (pos < data.length) {
            if (pos + 8 > data.length) throw invalid();

            String id = fourCc(data, pos);
            long size = le32(data, pos + 4);
            long end = pos + 8L + size;
            if (end > data.length) throw invalid();

            int start = pos + 8;
            switch (id) {
                case "ANIM", "ANMF" -> throw new BadRequestException("error.cardPhoto.animated");
                case "VP8X" -> {
                    if (size != 10 || canvas != null || pos != 12) throw invalid();
                    canvas = new int[]{le24(data, start + 4) + 1, le24(data, start + 7) + 1};
                }
                case "VP8 " -> {
                    if (image != null || size < 10) throw invalid();
                    if ((data[start + 3] & 0xFF) != 0x9D || (data[start + 4] & 0xFF) != 0x01
                            || (data[start + 5] & 0xFF) != 0x2A) {
                        throw invalid();
                    }
                    image = new int[]{le16(data, start + 6) & 0x3FFF, le16(data, start + 8) & 0x3FFF};
                }
                case "VP8L" -> {
                    // Lossless carries its own alpha, so a separate ALPH chunk beside it is malformed.
                    if (image != null || alphaSeen || size < 5 || (data[start] & 0xFF) != 0x2F) throw invalid();
                    long bits = le32(data, start + 1);
                    image = new int[]{(int) (bits & 0x3FFF) + 1, (int) ((bits >> 14) & 0x3FFF) + 1};
                }
                case "ALPH" -> {
                    // Alpha for a lossy frame only: after the VP8X header, once, and before the bitstream it describes.
                    if (canvas == null || alphaSeen || image != null) throw invalid();
                    alphaSeen = true;
                }
                default -> { /* EXIF, XMP, ICCP and unknown chunks never reach the stored JPEG */ }
            }

            pos = (int) (end + (size & 1));
        }

        if (image == null) throw invalid();
        if (canvas != null && (canvas[0] != image[0] || canvas[1] != image[1])) throw invalid();
        return image;
    }

    private static String fourCc(byte[] data, int offset) {
        return new String(data, offset, 4, StandardCharsets.ISO_8859_1);
    }

    private static int le16(byte[] d, int o) {
        return (d[o] & 0xFF) | ((d[o + 1] & 0xFF) << 8);
    }

    private static int le24(byte[] d, int o) {
        return le16(d, o) | ((d[o + 2] & 0xFF) << 16);
    }

    private static long le32(byte[] d, int o) {
        return (le24(d, o) | ((long) (d[o + 3] & 0xFF) << 24)) & 0xFFFFFFFFL;
    }

    private static BadRequestException invalid() {
        return new BadRequestException("error.cardPhoto.invalid");
    }
}
