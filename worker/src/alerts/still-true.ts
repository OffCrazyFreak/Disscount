/**
 * Whether a message `n` still holds on a day: the card runs, or the product is still watched. The watch is checked here
 * too, as the bell does, because the alerts job closes a removed one's row only after new prices.
 */
export function isStillTrue(day: string) {
  return `CASE n.kind
      WHEN 'CARD_EXPIRY' THEN (n.data->>'expiresOn')::date >= ${day}
      ELSE EXISTS (
        SELECT 1 FROM app.watchlist_item w
        LEFT JOIN catalogue.current_link l ON l.member_key = w.product_api_id
        WHERE w.user_id = n.user_id AND w.deleted_at IS NULL AND coalesce(l.product_key, w.product_api_id) = n.subject)
    END`;
}
