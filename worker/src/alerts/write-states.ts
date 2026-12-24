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

/** States of watches that are gone; the notification of such a watch closes with it. */
export async function removeStaleStates(client: pg.PoolClient) {
  await client.query(`
    DELETE FROM app.watch_state s WHERE NOT EXISTS (
      SELECT 1 FROM app.watchlist_item w
      JOIN app.app_user u ON u.id = w.user_id AND u.deleted_at IS NULL
      LEFT JOIN catalogue.current_link l ON l.member_key = w.product_api_id
      WHERE w.user_id = s.user_id AND w.deleted_at IS NULL AND coalesce(l.product_key, w.product_api_id) = s.product_key)`);
}
