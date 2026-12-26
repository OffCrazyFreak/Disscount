import type pg from "pg";

import type { IRule } from "./judge-offer.js";
import type { IOfferState } from "./next-state.js";

export interface IWatch {
  userId: string;
  productKey: string;
  rules: IRule[];
  /** First words of the pinned stores' names; none means every chain. */
  pinned: string[];
  settingsHash: string;
  /** Null for a new watch, or when its rules or pinned stores changed since. */
  state: IOfferState | null;
}

interface IWatchRow {
  userId: string;
  productKey: string;
  rules: IRule[];
  pinned: string[];
  settingsHash: string;
  isCurrent: boolean | null;
  onOffer: boolean;
  lastAlertCents: number | null;
  lastAlertOn: string | null;
}

// By main key, so an old and a new barcode of one product are one watch with the rules of both.
const WATCHES = `
  WITH pins AS (
    SELECT user_id, array_agg(DISTINCT name ORDER BY name) AS names
    FROM (SELECT user_id, lower(split_part(btrim(store_name), ' ', 1)) AS name FROM app.pinned_store) stores
    WHERE name <> '' GROUP BY user_id),
  watches AS (
    SELECT w.user_id, coalesce(l.product_key, w.product_api_id) AS product_key,
           json_agg(DISTINCT jsonb_build_object('type', w.watch_type, 'threshold', w.threshold_value)) AS rules
    FROM app.watchlist_item w
    JOIN app.app_user u ON u.id = w.user_id AND u.deleted_at IS NULL
    LEFT JOIN catalogue.current_link l ON l.member_key = w.product_api_id
    WHERE w.deleted_at IS NULL
    GROUP BY 1, 2),
  hashed AS (
    SELECT w.*, coalesce(p.names, '{}') AS pinned, md5(w.rules::text || coalesce(p.names, '{}')::text) AS settings_hash
    FROM watches w LEFT JOIN pins p ON p.user_id = w.user_id)
  SELECT w.user_id AS "userId", w.product_key AS "productKey", w.rules, w.pinned,
         w.settings_hash AS "settingsHash", s.settings_hash = w.settings_hash AS "isCurrent", s.on_offer AS "onOffer", s.last_alert_cents AS "lastAlertCents",
         s.last_alert_on::text AS "lastAlertOn"
  FROM hashed w
  LEFT JOIN app.watch_state s ON s.user_id = w.user_id AND s.product_key = w.product_key
  WHERE NOT $1 OR s.settings_hash IS DISTINCT FROM w.settings_hash
  ORDER BY w.product_key, w.user_id`;

/** Every live watch, or only those that are new or whose rules or pinned stores changed. */
export async function readWatches(
  client: pg.PoolClient,
  { onlyChanged }: { onlyChanged: boolean },
): Promise<IWatch[]> {
  const { rows } = await client.query<IWatchRow>(WATCHES, [onlyChanged]);

  return rows.map(
    ({ isCurrent, onOffer, lastAlertCents, lastAlertOn, ...watch }) => ({
      ...watch,
      state: isCurrent ? { onOffer, lastAlertCents, lastAlertOn } : null,
    }),
  );
}
