package pingai.push;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Only the public half; the price worker signs and sends with the private one. */
@ConfigurationProperties("push")
record PushProperties(String publicKey) {

    PushProperties {
        publicKey = publicKey == null || publicKey.isBlank() ? null : publicKey.strip();
    }
}
