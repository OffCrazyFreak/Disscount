package pingai.productimage.catalog;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.regex.Pattern;
import pingai.shared.CanonicalBarcode;

public final class Barcodes {

    // The worker's keys as prices.product holds them: a barcode of any length, or the chain's code and its own code.
    private static final Pattern PRODUCT_KEY =
            Pattern.compile("[0-9]{8,50}|[a-z0-9_-]+:(?=.*[^\\s\\p{Z}\\x{FEFF}])[^\\p{Cc}\\p{Zl}\\p{Zp}\\p{Cf}]+");
    private static final int MAX_KEY_LENGTH = 50;

    private Barcodes() {}

    /** A product key as prices.product holds it: a barcode, or a chain-scoped key such as konzum:12345. */
    public static boolean isProductKey(String key) {
        return key != null && key.length() <= MAX_KEY_LENGTH && PRODUCT_KEY.matcher(key).matches();
    }

    /** A barcode names its own photo folder; a chain key's code may hold a slash or a space, so a hash names its folder. */
    public static String storageFolder(String key) {
        if (key.chars().allMatch(c -> c >= '0' && c <= '9')) return key;

        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8));
            return "key-" + HexFormat.of().formatHex(digest, 0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * A GTIN with a valid check digit, minus the in-store codes no public database can know. Lengths 9 to 11 are a
     * GTIN with its leading zeros stripped, the way cijene-api sends it; zeros add nothing to the check digit.
     */
    public static boolean isPublicGtin(String code) {
        if (!isEanShape(code)) return false;
        int length = code.length();

        // Judged on the padded form: 020000004 is the in-store GTIN-8 20000004 with zeros in front.
        boolean stripped = length >= 9 && length <= 11;
        if (stripped && CanonicalBarcode.isRestrictedCirculation(code)) return false;

        // GS1 prefixes 20 to 29 are restricted circulation: weighed goods and a shop's own labels.
        if (length == 13 && code.charAt(0) == '2') return false;

        int sum = 0;
        for (int i = length - 2, weight = 3; i >= 0; i--, weight = 4 - weight) {
            sum += (code.charAt(i) - '0') * weight;
        }
        return (10 - sum % 10) % 10 == code.charAt(length - 1) - '0';
    }

    /** EANs as the product page uses them: plain digits, 8 to 14 long. */
    public static boolean isEanShape(String ean) {
        if (ean == null || ean.length() < 8 || ean.length() > 14) return false;
        for (int i = 0; i < ean.length(); i++) {
            char c = ean.charAt(i);
            // ASCII only: Character.isDigit also takes other scripts' digits, which would spell one code many ways.
            if (c < '0' || c > '9') return false;
        }
        return true;
    }
}
