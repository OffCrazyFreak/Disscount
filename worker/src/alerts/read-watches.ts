import type pg from "pg";

import { watchSettings } from "./watch-settings.js";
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
${watchSettings("all")}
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
