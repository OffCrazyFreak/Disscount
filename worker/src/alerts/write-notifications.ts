import type pg from "pg";

import type { IOutcome } from "./write-states.js";

// A silent refresh keeps what was seen and sent; news makes the row new again on every channel.
const OPEN = `
  INSERT INTO app.notification AS n (user_id, kind, subject, data, created_at, news_at)
  SELECT r.user_id, 'PRICE_DROP', r.product_key,
         jsonb_build_object(
           'name', coalesce(p.name, r.product_key), 'sizeAmount', trim_scale(p.size_amount), 'sizeUnit', p.size_unit,
           'usualCents', r.usual_cents, 'priceDate', $2::date,
           'shops', (
             SELECT jsonb_agg(shop || jsonb_build_object('isSale', EXISTS (
               SELECT 1 FROM prices.product m
               JOIN prices.chain_product cp ON cp.product_id = m.id
               JOIN prices.chain c ON c.id = cp.chain_id AND c.code = shop->>'chain'
               JOIN prices.current_price a ON a.chain_product_id = cp.id AND a.special_cents > 0
                 AND a.available IS DISTINCT FROM false
               WHERE m.key = ANY(ARRAY(
                 SELECT r.product_key UNION ALL
                 SELECT l.member_key FROM catalogue.current_link l WHERE l.product_key = r.product_key))))
               ORDER BY place)
             FROM jsonb_array_elements(r.shops) WITH ORDINALITY AS s(shop, place))),
         now() AT TIME ZONE 'UTC', CASE WHEN r.is_news THEN now() AT TIME ZONE 'UTC' END
  FROM jsonb_to_recordset($1::jsonb) AS r(user_id uuid, product_key text, usual_cents int, shops jsonb, is_news boolean)
  LEFT JOIN prices.search_product p ON p.key = r.product_key
  ON CONFLICT (user_id, kind, subject) WHERE ended_at IS NULL DO UPDATE SET
    data = excluded.data,
    news_at = coalesce(excluded.news_at, n.news_at),
    seen_at = CASE WHEN excluded.news_at IS NULL THEN n.seen_at END,
    pushed_on = CASE WHEN excluded.news_at IS NULL THEN n.pushed_on END
  WHERE excluded.news_at IS NOT NULL OR n.data IS DISTINCT FROM excluded.data`;

const CLOSE = `
  UPDATE app.notification n SET ended_at = now() AT TIME ZONE 'UTC'
  FROM jsonb_to_recordset($1::jsonb) AS r(user_id uuid, product_key text)
  WHERE n.kind = 'PRICE_DROP' AND n.ended_at IS NULL AND n.user_id = r.user_id AND n.subject = r.product_key`;

const KEEP_ENDED = "90 days";

/** One open row per watch on offer in a shop that sells it today; every other watch's row closes. */
export async function writeNotifications(
  client: pg.PoolClient,
  outcomes: IOutcome[],
  priceDate: string,
) {
  const [open, close] = [true, false].map((isOnOffer) =>
    outcomes
      .filter(({ judged }) => judged.offers.length > 0 === isOnOffer)
      .map(({ watch, judged, isAlert }) => ({
        user_id: watch.userId,
        product_key: watch.productKey,
        usual_cents: judged.usualCents,
        shops: judged.offers,
        is_news: isAlert,
      })),
  );

  await client.query(OPEN, [JSON.stringify(open), priceDate]);
  await client.query(CLOSE, [JSON.stringify(close)]);
}

/** Runs after the stale states are gone, so a removed watch or a barcode joined to another leaves no open row. */
export async function closeStaleNotifications(client: pg.PoolClient) {
  await client.query(`
    UPDATE app.notification n SET ended_at = now() AT TIME ZONE 'UTC'
    WHERE n.kind = 'PRICE_DROP' AND n.ended_at IS NULL AND NOT EXISTS (
      SELECT 1 FROM app.watch_state s WHERE s.user_id = n.user_id AND s.product_key = n.subject)`);

  // The last case: rows a run wrote while their account was being deleted.
  await client.query(
    `DELETE FROM app.notification n WHERE n.ended_at < (now() AT TIME ZONE 'UTC') - $1::interval
       OR EXISTS (SELECT 1 FROM app.app_user u WHERE u.id = n.user_id AND u.deleted_at IS NOT NULL)`,
    [KEEP_ENDED],
  );
}
