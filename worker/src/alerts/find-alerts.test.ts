import { readFile } from "node:fs/promises";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startPricesDatabase } from "../../test/postgres.js";

import { isRunLockHeld, tryRunLock } from "../db/run-lock.js";
import { findAlerts } from "./find-alerts.js";

const ANA = "00000000-0000-0000-0000-000000000001";
const IVO = "00000000-0000-0000-0000-000000000002";
const MILK = "3850000000015";
const OLD_MILK = "3850000000022";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
  // Only the columns the worker's login may read (db/database-roles.sql).
  await pool.query(`
    CREATE SCHEMA app;
    CREATE TABLE app.app_user (id uuid PRIMARY KEY, deleted_at timestamp);
    CREATE TABLE app.pinned_store (user_id uuid, store_name text);
    CREATE TABLE app.watchlist_item (user_id uuid, product_api_id text, watch_type text, threshold_value float8, deleted_at timestamp);`);
  await pool.query(
    await readFile(
      new URL(
        "../../../backend/src/main/resources/db/migration/V38__price_alerts.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

// Milk at 3.00 in Konzum and 3.20 in Spar for months, watched by Ana, with one run done on the first of December.
beforeEach(async () => {
  await pool.query(`
    TRUNCATE app.app_user, app.pinned_store, app.watchlist_item, app.watch_state, app.price_alert, app.alert_run,
      catalogue.product_link, prices.search_product, prices.archive_version, prices.chain_price_history,
      prices.current_price, prices.chain_product, prices.product, prices.store, prices.chain CASCADE;
    INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES (1, 'konzum', '2026-01-01'), (2, 'spar', '2026-01-01');
    INSERT INTO prices.product (id, key) OVERRIDING SYSTEM VALUE VALUES (1, '${MILK}'), (2, '${OLD_MILK}');
    INSERT INTO prices.chain_product (id, chain_id, code, product_id, first_seen) OVERRIDING SYSTEM VALUE VALUES
      (11, 1, 'm', 1, '2026-01-01'), (12, 2, 'm', 1, '2026-01-01');
    INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, special_cents, changed_on) VALUES
      (11, 1, 300, 240, '2026-12-02'), (12, 2, 320, NULL, '2026-01-01');
    INSERT INTO prices.search_product (key, name, chain_ids, stores, min_cents, folded_name, document, type_sure, variants, size_amount, size_unit)
      VALUES ('${MILK}', 'Mlijeko', '{1,2}', 2, 240, 'mlijeko', '', false, '{}', 1, 'l');
    INSERT INTO app.app_user (id) VALUES ('${ANA}'), ('${IVO}');`);
  await price(11, "2026-01-01", 300);
  await price(12, "2026-01-01", 320);
  await watch(ANA, MILK);
  await version("2026-12-01");
  await findAlerts(pool);
});

function price(codeId: number, date: string, cents: number | null) {
  return pool.query(
    `INSERT INTO prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores)
     VALUES ($1, $2, $3, $3, $3, $4) ON CONFLICT (chain_product_id, data_date) DO UPDATE SET avg_cents = $3, min_cents = $3`,
    [codeId, date, cents, cents === null ? 0 : 1],
  );
}

function version(date: string, time = "09:00") {
  return pool.query(
    "INSERT INTO prices.archive_version (data_date, updated, size, imported_at, chains) VALUES ($1, $2, 1, now(), '[]')",
    [date, `${date} ${time}Z`],
  );
}

function watch(
  userId: string,
  key: string,
  type = "PERCENTAGE",
  threshold = 10,
) {
  return pool.query(
    "INSERT INTO app.watchlist_item VALUES ($1, $2, $3, $4, NULL)",
    [userId, key, type, threshold],
  );
}

async function alerts() {
  const { rows } = await pool.query<{ row: string }>(`
    SELECT concat_ws(' ', right(user_id::text, 1), product_key, price_date, array_to_string(chains, ','), price_cents, usual_cents) AS row
    FROM app.price_alert ORDER BY price_date, user_id, product_key`);

  return rows.map(({ row }) => row);
}

describe("findAlerts", () => {
  it("finds a drop once, with the product's name, size and whether the shop declared a sale", async () => {
    await price(11, "2026-12-02", 240);
    await version("2026-12-02");

    expect(await findAlerts(pool)).toEqual({
      date: "2026-12-02",
      watches: 1,
      alerts: 1,
    });
    expect(await findAlerts(pool)).toBeNull();
    await version("2026-12-02", "20:00");
    expect(await findAlerts(pool)).toEqual({
      date: "2026-12-02",
      watches: 1,
      alerts: 0,
    });

    expect(await alerts()).toEqual([`1 ${MILK} 2026-12-02 konzum 240 300`]);
    const { rows } = await pool.query(
      "SELECT product_name, size_amount::float8, size_unit, declared_sale, seen_at FROM app.price_alert",
    );
    expect(rows).toEqual([
      {
        product_name: "Mlijeko",
        size_amount: 1,
        size_unit: "l",
        declared_sale: true,
        seen_at: null,
      },
    ]);
  });

  it("makes a deeper drop on the same day new again instead of adding a second alert", async () => {
    await price(11, "2026-12-02", 240);
    await version("2026-12-02");
    await findAlerts(pool);
    await pool.query("UPDATE app.price_alert SET seen_at = now()");
    await price(11, "2026-12-02", 200);
    await version("2026-12-02", "20:00");
    await findAlerts(pool);

    expect(await alerts()).toEqual([`1 ${MILK} 2026-12-02 konzum 200 300`]);
    const { rows } = await pool.query("SELECT seen_at FROM app.price_alert");
    expect(rows).toEqual([{ seen_at: null }]);
  });

  it("looks only at the pinned stores, and starts again silently when they change", async () => {
    await pool.query("INSERT INTO app.pinned_store VALUES ($1, 'spar')", [ANA]);
    await price(11, "2026-12-02", 240);
    await version("2026-12-02");
    await findAlerts(pool);
    expect(await alerts()).toEqual([]);

    await pool.query("DELETE FROM app.pinned_store");
    await version("2026-12-03");
    await findAlerts(pool);
    expect(await alerts()).toEqual([]);
  });

  it("tells a watch made after a run about a drop in the day's next version", async () => {
    await watch(IVO, MILK);
    await findAlerts(pool);
    await price(11, "2026-12-01", 240);
    await version("2026-12-01", "11:00");
    await findAlerts(pool);

    expect(await alerts()).toEqual([
      `1 ${MILK} 2026-12-01 konzum 240 300`,
      `2 ${MILK} 2026-12-01 konzum 240 300`,
    ]);
  });

  it("tells a watch made while that version was importing too", async () => {
    await price(11, "2026-12-01", 240);
    await watch(IVO, MILK);
    await version("2026-12-01", "11:00");
    await findAlerts(pool);

    expect(await alerts()).toHaveLength(2);
  });

  it("says nothing about an offer that already ran when the watch was made", async () => {
    await price(11, "2026-12-02", 240);
    await version("2026-12-02");
    await findAlerts(pool);
    await watch(IVO, MILK);
    await findAlerts(pool);
    await version("2026-12-03");
    await findAlerts(pool);

    expect(await alerts()).toEqual([`1 ${MILK} 2026-12-02 konzum 240 300`]);
  });

  it("keeps the last alert when another store of a pinned chain is added", async () => {
    const pin = (name: string) =>
      pool.query("INSERT INTO app.pinned_store VALUES ($1, $2)", [ANA, name]);

    await pin("Konzum Ilica");
    await findAlerts(pool);
    await price(11, "2026-12-02", 240);
    await version("2026-12-02");
    await findAlerts(pool);
    await pin("Konzum Vukovarska");
    await price(11, "2026-12-03", 300);
    await version("2026-12-03");
    await findAlerts(pool);
    await price(11, "2026-12-04", 240);
    await version("2026-12-04");
    await findAlerts(pool);

    expect(await alerts()).toHaveLength(1);
  });

  it("catches up after days without a run", async () => {
    await price(11, "2026-12-03", 240);
    await version("2026-12-06");
    await findAlerts(pool);

    expect(await alerts()).toEqual([`1 ${MILK} 2026-12-06 konzum 240 300`]);
  });

  it("watches an old and a new barcode as one product, with the rules of both", async () => {
    await watch(ANA, OLD_MILK, "ABSOLUTE", 0.1);
    await pool.query(
      "INSERT INTO catalogue.product_link (member_key, product_key, method, from_day) VALUES ($1, $2, 'owner', '2026-12-01')",
      [OLD_MILK, MILK],
    );
    await price(11, "2026-12-02", 285);
    await version("2026-12-02");

    expect(await findAlerts(pool)).toEqual({
      date: "2026-12-02",
      watches: 1,
      alerts: 1,
    });
  });

  it("keeps nothing for a removed watch, a deleted account or an alert older than 90 days", async () => {
    await watch(IVO, MILK);
    await price(11, "2026-12-02", 240);
    await version("2026-12-02");
    await findAlerts(pool);
    await pool.query(
      "UPDATE app.app_user SET deleted_at = now() WHERE id = $1",
      [IVO],
    );
    await pool.query(
      "UPDATE app.price_alert SET created_at = now() - interval '91 days' WHERE user_id = $1",
      [ANA],
    );
    await pool.query(
      "UPDATE app.watchlist_item SET deleted_at = now() WHERE user_id = $1",
      [ANA],
    );
    await version("2026-12-03");
    await findAlerts(pool);

    expect(await alerts()).toEqual([]);
    expect((await pool.query("SELECT 1 FROM app.watch_state")).rowCount).toBe(
      0,
    );
  });

  it("forgets an alert after 90 days while its watch goes on", async () => {
    await price(11, "2026-12-02", 240);
    await version("2026-12-02");
    await findAlerts(pool);
    const age = (days: number) =>
      pool.query(
        "UPDATE app.price_alert SET created_at = now() - make_interval(days => $1)",
        [days],
      );

    await age(89);
    await version("2026-12-03");
    await findAlerts(pool);
    expect(await alerts()).toHaveLength(1);

    await age(91);
    await version("2026-12-04");
    await findAlerts(pool);
    expect(await alerts()).toEqual([]);
  });
});

describe("isRunLockHeld", () => {
  it("sees an import's lock without taking it", async () => {
    const lock = await tryRunLock(pool);

    expect(await isRunLockHeld(pool)).toBe(true);
    await lock!.release();
    expect(await isRunLockHeld(pool)).toBe(false);
  });
});
