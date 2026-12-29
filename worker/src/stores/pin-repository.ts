import type pg from "pg";

import type {
  IResolvedLocation,
  LocationSource,
} from "./store-location-types.js";

export interface IStoreRow {
  chain: string;
  code: string;
  address: string | null;
  city: string | null;
  zipcode: string | null;
  lat: number | null;
  lon: number | null;
  phone: string | null;
  pinSource: LocationSource | null;
  /** The address the pin was found for; null for a pin saved without one. */
  pinAddress: string | null;
  lastAttemptAt: Date | null;
  geoapifyMissedAt: Date | null;
}

export type SaveLocation = (
  store: { chain: string; code: string; address: string | null },
  location: IResolvedLocation,
) => Promise<void>;

export async function readStores(pool: pg.Pool): Promise<IStoreRow[]> {
  const result = await pool.query<IStoreRow>(
    `SELECT c.code AS chain, s.code, s.address, s.city, s.zipcode, s.lat, s.lon, s.phone,
            s.pin_source AS "pinSource", s.pin_address AS "pinAddress",
            a.last_attempt_at AS "lastAttemptAt", a.geoapify_missed_at AS "geoapifyMissedAt"
     FROM prices.store s
     JOIN prices.chain c ON c.id = s.chain_id
     LEFT JOIN prices.store_pin_attempt a ON a.store_id = s.id
     ORDER BY c.code, s.code`,
  );

  return result.rows;
}

const STORE_ID = `(SELECT s.id FROM prices.store s JOIN prices.chain c ON c.id = s.chain_id WHERE c.code = $1 AND s.code = $2)`;

/** No lookup overwrites a manual pin: those come only from the reviewed override list (`pin-overrides.ts`). */
export function createPinRepository(pool: pg.Pool) {
  const save: SaveLocation = async (store, location) => {
    await pool.query(
      `UPDATE prices.store s
       SET lat = $3, lon = $4, pin_source = $5, pin_precision = $6, pin_address = $7, pinned_at = now()
       FROM prices.chain c
       WHERE c.id = s.chain_id AND c.code = $1 AND s.code = $2
         AND (s.pin_source IS DISTINCT FROM 'manual' OR $5 = 'manual')`,
      [
        store.chain,
        store.code,
        location.lat,
        location.lon,
        location.source,
        location.precision,
        store.address,
      ],
    );
  };

  /** A stale pin that no source finds again must not keep pointing at the old building. */
  async function recordFailedAttempt(chain: string, code: string) {
    await pool.query(
      `UPDATE prices.store s
       SET lat = NULL, lon = NULL, pin_source = NULL, pin_precision = NULL, pin_address = NULL, pinned_at = NULL
       FROM prices.chain c
       WHERE c.id = s.chain_id AND c.code = $1 AND s.code = $2 AND s.pin_source IS DISTINCT FROM 'manual'`,
      [chain, code],
    );
    await pool.query(
      `INSERT INTO prices.store_pin_attempt (store_id, attempts, last_attempt_at)
       SELECT ${STORE_ID}, 1, now()
       ON CONFLICT (store_id) DO UPDATE
       SET attempts = prices.store_pin_attempt.attempts + 1, last_attempt_at = now()`,
      [chain, code],
    );
  }

  /** Kept apart from the attempt time, so a Geoapify miss cannot hold a store back from Nominatim. */
  async function recordGeoapifyMiss(chain: string, code: string) {
    await pool.query(
      `INSERT INTO prices.store_pin_attempt (store_id, geoapify_missed_at)
       SELECT ${STORE_ID}, now()
       ON CONFLICT (store_id) DO UPDATE SET geoapify_missed_at = now()`,
      [chain, code],
    );
  }

  /** The store is due for a lookup at once, whatever the last attempt, as a stale pin was before. */
  async function clearPin(chain: string, code: string) {
    await pool.query(
      `UPDATE prices.store s
       SET lat = NULL, lon = NULL, pin_source = NULL, pin_precision = NULL, pin_address = NULL, pinned_at = NULL
       FROM prices.chain c
       WHERE c.id = s.chain_id AND c.code = $1 AND s.code = $2 AND s.pin_source IS NOT NULL`,
      [chain, code],
    );
    await pool.query(
      `UPDATE prices.store_pin_attempt SET last_attempt_at = NULL WHERE store_id = ${STORE_ID}`,
      [chain, code],
    );
  }

  /** Sets or clears a store's number; the phone step decides when a finder may replace one. */
  async function savePhone(
    store: { chain: string; code: string; address: string | null },
    phone: string | null,
  ): Promise<boolean> {
    // The address it was matched on, so an import that moved the store meanwhile keeps the number off it.
    const result = await pool.query(
      `UPDATE prices.store s SET phone = $3
       FROM prices.chain c
       WHERE c.id = s.chain_id AND c.code = $1 AND s.code = $2 AND s.phone IS DISTINCT FROM $3
         AND s.address IS NOT DISTINCT FROM $4`,
      [store.chain, store.code, phone, store.address],
    );

    return (result.rowCount ?? 0) > 0;
  }

  /** The register's own date, which its licence asks to show beside the credit. */
  async function saveSourceDate(source: "dgu", date: string) {
    await pool.query(
      `INSERT INTO prices.store_source (source, data_date, read_at) VALUES ($1, $2, now())
       ON CONFLICT (source) DO UPDATE SET data_date = excluded.data_date, read_at = excluded.read_at`,
      [source, date],
    );
  }

  return {
    save,
    recordFailedAttempt,
    recordGeoapifyMiss,
    clearPin,
    savePhone,
    saveSourceDate,
  };
}
