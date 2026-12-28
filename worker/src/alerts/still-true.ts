import { watchSettings } from "./watch-settings.js";

function cardOrWatch(day: string, watch: string) {
  return `CASE n.kind
      WHEN 'CARD_EXPIRY' THEN (n.data->>'expiresOn')::date >= ${day}
      ELSE EXISTS (${watch})
    END`;
}

/** The cheap test for searching everyone: a card not yet expired, or a product still watched. */
export function isStillWanted(day: string) {
  return cardOrWatch(
    day,
    `
        SELECT 1 FROM app.watchlist_item w
        LEFT JOIN catalogue.current_link l ON l.member_key = w.product_api_id
        WHERE w.user_id = n.user_id AND w.deleted_at IS NULL AND coalesce(l.product_key, w.product_api_id) = n.subject`,
  );
}

/** Whether a message `n` still holds on a day, under the watch as it is now; too slow to run over everyone. */
export function isStillTrue(day: string) {
  return cardOrWatch(
    day,
    `
        ${watchSettings("n.user_id", "n.subject")}
        SELECT 1 FROM hashed h
        JOIN app.watch_state s ON s.user_id = h.user_id AND s.product_key = h.product_key
        WHERE s.on_offer AND s.settings_hash = h.settings_hash`,
  );
}

/** Whether the alerts job has yet to look at a new or changed watch of this person. */
export function hasUncheckedWatch(userId: string) {
  return `EXISTS (
    ${watchSettings(userId)}
    SELECT 1 FROM hashed h
    LEFT JOIN app.watch_state s ON s.user_id = h.user_id AND s.product_key = h.product_key
    WHERE s.settings_hash IS DISTINCT FROM h.settings_hash)`;
}
