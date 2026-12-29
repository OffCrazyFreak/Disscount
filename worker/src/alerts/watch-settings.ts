/** Claims must use the same linked keys, thresholds and pinned chains as the offer calculation. */
export function watchSettings(userId?: string, productKey?: string) {
  const pins = userId ? `WHERE user_id = ${userId}` : "";
  const watch = [
    userId ? `AND w.user_id = ${userId}` : "",
    productKey
      ? `AND coalesce(l.product_key, w.product_api_id) = ${productKey}`
      : "",
  ].join(" ");

  return `
  WITH pins AS (
    SELECT user_id, array_agg(DISTINCT name ORDER BY name) AS names
    FROM (SELECT user_id, lower(split_part(btrim(store_name), ' ', 1)) AS name FROM app.pinned_store ${pins}) stores
    WHERE name <> '' GROUP BY user_id),
  watches AS (
    SELECT w.user_id, coalesce(l.product_key, w.product_api_id) AS product_key,
           json_agg(DISTINCT jsonb_build_object('type', w.watch_type, 'threshold', w.threshold_value)) AS rules
    FROM app.watchlist_item w
    JOIN app.app_user u ON u.id = w.user_id AND u.deleted_at IS NULL
    LEFT JOIN catalogue.current_link l ON l.member_key = w.product_api_id
    WHERE w.deleted_at IS NULL ${watch}
    GROUP BY 1, 2),
  hashed AS (
    SELECT w.*, coalesce(p.names, '{}') AS pinned, md5(w.rules::text || coalesce(p.names, '{}')::text) AS settings_hash
    FROM watches w LEFT JOIN pins p ON p.user_id = w.user_id)
`;
}
