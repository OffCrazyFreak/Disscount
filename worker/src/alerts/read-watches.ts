import { createHash } from "node:crypto";

import type pg from "pg";

import type { IRule } from "./judge-offer.js";
import type { IOfferState } from "./next-state.js";

export interface IWatch {
  userId: string;
  productKey: string;
  rules: IRule[];
  /** Pinned store names; none means every chain. */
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
  settingsHash: string | null;
  onOffer: boolean;
  lastAlertCents: number | null;
  lastAlertOn: string | null;
}

// By main key, so an old and a new barcode of one product are one watch with the rules of both.
const WATCHES = `
  WITH pins AS (
    SELECT user_id, array_agg(DISTINCT store_name ORDER BY store_name) AS names FROM app.pinned_store GROUP BY user_id),
  watches AS (
    SELECT w.user_id, coalesce(l.product_key, w.product_api_id) AS product_key,
           json_agg(DISTINCT jsonb_build_object('type', w.watch_type, 'threshold', w.threshold_value)) AS rules
    FROM app.watchlist_item w
    JOIN app.app_user u ON u.id = w.user_id AND u.deleted_at IS NULL
    LEFT JOIN catalogue.current_link l ON l.member_key = w.product_api_id
    WHERE w.deleted_at IS NULL
    GROUP BY 1, 2)
  SELECT w.user_id AS "userId", w.product_key AS "productKey", w.rules, coalesce(p.names, '{}') AS pinned,
         s.settings_hash AS "settingsHash", s.on_offer AS "onOffer", s.last_alert_cents AS "lastAlertCents",
         s.last_alert_on::text AS "lastAlertOn"
  FROM watches w
  LEFT JOIN pins p ON p.user_id = w.user_id
  LEFT JOIN app.watch_state s ON s.user_id = w.user_id AND s.product_key = w.product_key
  ORDER BY w.product_key, w.user_id`;

function hashSettings(rules: IRule[], pinned: string[]): string {
  return createHash("sha256")
    .update(JSON.stringify([rules, pinned]))
    .digest("hex");
}

export async function readWatches(client: pg.PoolClient): Promise<IWatch[]> {
  const { rows } = await client.query<IWatchRow>(WATCHES);

  return rows.map((row) => {
    const settingsHash = hashSettings(row.rules, row.pinned);
    const { onOffer, lastAlertCents, lastAlertOn } = row;

    return {
      userId: row.userId,
      productKey: row.productKey,
      rules: row.rules,
      pinned: row.pinned,
      settingsHash,
      state:
        row.settingsHash === settingsHash
          ? { onOffer, lastAlertCents, lastAlertOn }
          : null,
    };
  });
}
