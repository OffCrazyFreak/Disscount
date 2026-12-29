package pingai.push;

import java.time.LocalDate;
import jakarta.annotation.Nullable;

/**
 * @param publicKey the key a browser needs to sign up, null while this site sends no push
 * @param isOn the account's switch, null until the person chose
 * @param isDeviceSaved whether this browser gets the messages
 * @param lastSentOn the day of the last message that reached a browser of the person, which is also its tag
 */
record PushDto(
        @Nullable String publicKey, @Nullable Boolean isOn, boolean isDeviceSaved, int hour, @Nullable LocalDate lastSentOn) {
}
