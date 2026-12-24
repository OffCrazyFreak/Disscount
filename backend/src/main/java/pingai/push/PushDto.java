package pingai.push;

import jakarta.annotation.Nullable;

/**
 * @param publicKey the key a browser needs to sign up, null while this site sends no push
 * @param isOn the account's switch, null until the person chose
 * @param isDeviceSaved whether this browser gets the messages
 */
record PushDto(@Nullable String publicKey, @Nullable Boolean isOn, boolean isDeviceSaved, int hour) {
}
