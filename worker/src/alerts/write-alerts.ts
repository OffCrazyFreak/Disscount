import type pg from "pg";

import type { IJudgement } from "./judge-offer.js";
import type { IOfferState } from "./next-state.js";
import type { IWatch } from "./read-watches.js";

export interface IOutcome {
  watch: IWatch;
  judged: IJudgement;
  state: IOfferState;
  isAlert: boolean;
}

const STATES = `
  INSERT INTO app.watch_state AS s
    (user_id, product_key, best_cents, best_chain, lowest_cents, usual_cents, on_offer, last_alert_cents, last_alert_on,
     settings_hash)
  SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(user_id uuid, product_key text, best_cents int, best_chain text,
    lowest_cents int, usual_cents int, on_offer boolean, last_alert_cents int, last_alert_on date, settings_hash text)
  ON CONFLICT (user_id, product_key) DO UPDATE SET
    best_cents = excluded.best_cents, best_chain = excluded.best_chain, lowest_cents = excluded.lowest_cents,
    usual_cents = excluded.usual_cents, on_offer = excluded.on_offer, last_alert_cents = excluded.last_alert_cents,
    last_alert_on = excluded.last_alert_on, settings_hash = excluded.settings_hash
  WHERE s IS DISTINCT FROM excluded`;

// A second, deeper drop on the same day updates the row and makes it new again.
const ALERTS = `
  INSERT INTO app.price_alert
    (user_id, product_key, product_name, size_amount, size_unit, chains, price_cents, lowest_cents, usual_cents,
     declared_sale, price_date, created_at)
  SELECT r.user_id, r.product_key, coalesce(p.name, r.product_key), p.size_amount, p.size_unit, r.chains, r.price_cents,
         r.lowest_cents, r.usual_cents,
         EXISTS (
           SELECT 1 FROM prices.product m
           JOIN prices.chain_product cp ON cp.product_id = m.id
           JOIN prices.chain c ON c.id = cp.chain_id AND c.code = r.chains[1]
           JOIN prices.current_price a ON a.chain_product_id = cp.id AND a.special_cents > 0
             AND a.available IS DISTINCT FROM false
           WHERE m.key = ANY(ARRAY(
             SELECT r.product_key UNION ALL
             SELECT l.member_key FROM catalogue.current_link l WHERE l.product_key = r.product_key))),
         $2, now() AT TIME ZONE 'UTC'
  FROM jsonb_to_recordset($1::jsonb) AS r(user_id uuid, product_key text, chains text[], price_cents int,
    lowest_cents int, usual_cents int)
  LEFT JOIN prices.search_product p ON p.key = r.product_key
  ON CONFLICT (user_id, product_key, price_date) DO UPDATE SET
    chains = excluded.chains, price_cents = excluded.price_cents, lowest_cents = excluded.lowest_cents,
    usual_cents = excluded.usual_cents, declared_sale = excluded.declared_sale, created_at = excluded.created_at,
    seen_at = NULL`;

export async function writeStates(client: pg.PoolClient, outcomes: IOutcome[]) {
  const rows = outcomes.map(({ watch, judged, state }) => ({
    user_id: watch.userId,
    product_key: watch.productKey,
    best_cents: judged.best?.avgCents,
    best_chain: judged.best?.chain,
    lowest_cents: judged.best?.lowestCents,
    usual_cents: judged.usualCents,
    on_offer: state.onOffer,
    last_alert_cents: state.lastAlertCents,
    last_alert_on: state.lastAlertOn,
    settings_hash: watch.settingsHash,
  }));

  await client.query(STATES, [JSON.stringify(rows)]);
}

export async function writeAlerts(
  client: pg.PoolClient,
  outcomes: IOutcome[],
  priceDate: string,
) {
  const rows = outcomes
    .filter(({ isAlert }) => isAlert)
    .map(({ watch, judged }) => ({
      user_id: watch.userId,
      product_key: watch.productKey,
      chains: judged.offerChains,
      price_cents: judged.best!.avgCents,
      lowest_cents: judged.best!.lowestCents,
      usual_cents: judged.usualCents,
    }));

  if (rows.length > 0) {
    await client.query(ALERTS, [JSON.stringify(rows), priceDate]);
  }

  return rows.length;
}

const KEEP_ALERTS = "90 days";

/** States of watches that are gone, alerts past 90 days, and rows a run wrote while their account was being deleted. */
export async function removeStale(client: pg.PoolClient) {
  await client.query(`
    DELETE FROM app.watch_state s WHERE NOT EXISTS (
      SELECT 1 FROM app.watchlist_item w
      JOIN app.app_user u ON u.id = w.user_id AND u.deleted_at IS NULL
      LEFT JOIN catalogue.current_link l ON l.member_key = w.product_api_id
      WHERE w.user_id = s.user_id AND w.deleted_at IS NULL AND coalesce(l.product_key, w.product_api_id) = s.product_key)`);
  await client.query(
    `DELETE FROM app.price_alert a WHERE a.created_at < (now() AT TIME ZONE 'UTC') - $1::interval
       OR EXISTS (SELECT 1 FROM app.app_user u WHERE u.id = a.user_id AND u.deleted_at IS NOT NULL)`,
    [KEEP_ALERTS],
  );
}
