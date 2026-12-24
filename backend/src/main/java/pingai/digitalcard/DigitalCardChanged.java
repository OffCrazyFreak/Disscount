package pingai.digitalcard;

import java.util.UUID;

/** A card was saved, archived, taken out of the archive or deleted; published inside the transaction that did it. */
public record DigitalCardChanged(UUID userId, UUID cardId) {
}
