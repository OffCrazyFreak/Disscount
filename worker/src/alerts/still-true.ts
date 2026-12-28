import { watchSettings } from "./watch-settings.js";

/** Whether a message `n` still holds on a day; the alerts job closes a removed watch only after new prices. */
export function isStillTrue(day: string) {
  return `CASE n.kind
      WHEN 'CARD_EXPIRY' THEN (n.data->>'expiresOn')::date >= ${day}
      ELSE EXISTS (
        ${watchSettings("notification")}
        SELECT 1 FROM hashed h
        JOIN app.watch_state s ON s.user_id = h.user_id AND s.product_key = h.product_key
        WHERE s.on_offer AND s.settings_hash = h.settings_hash)
    END`;
}
