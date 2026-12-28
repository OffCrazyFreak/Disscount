import { readFile } from "node:fs/promises";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { groupPrices } from "../../test/group-prices.js";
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

  for (const file of [
    "V38__price_alerts.sql",
    "V39__one_table_for_all_messages.sql",
  ]) {
    const migration = new URL(
      `../../../backend/src/main/resources/db/migration/${file}`,
      import.meta.url,
    );

    await pool.query(await readFile(migration, "utf8"));
  }
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

// Milk at 3.00 in Konzum and 3.20 in Spar for months, watched by Ana, with one run done on the first of December.
beforeEach(async () => {
  await pool.query(`
    TRUNCATE app.app_user, app.pinned_store, app.watchlist_item, app.watch_state, app.notification, app.alert_run,
      catalogue.product_link, prices.search_product, prices.archive_version, prices.chain_price_history,
      prices.price_group, prices.price_group_state, prices.price_group_check, prices.current_price, prices.chain_product, prices.product, prices.store, prices.chain CASCADE;
    INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES (1, 'konzum', '2026-01-01'), (2, 'spar', '2026-01-01');
    INSERT INTO prices.product (id, key) OVERRIDING SYSTEM VALUE VALUES (1, '${MILK}'), (2, '${OLD_MILK}');
    INSERT INTO prices.chain_product (id, chain_id, code, product_id, first_seen) OVERRIDING SYSTEM VALUE VALUES
      (11, 1, 'm', 1, '2026-01-01'), (12, 2, 'm', 1, '2026-01-01');
    INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, special_cents, changed_on) VALUES
      (11, 1, 300, 240, '2026-12-02'), (12, 2, 320, NULL, '2026-01-01');
    INSERT INTO prices.search_product (key, name, chain_ids, stores, min_cents, folded_name, document, type_sure, variants, size_amount, size_unit)
      VALUES ('${MILK}', 'Mlijeko', '{1,2}', 2, 240, 'mlijeko', '', false, '{}', 1, 'l');
    INSERT INTO app.app_user (id) VALUES ('${ANA}'), ('${IVO}');`);
  await groupPrices(pool);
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

/** Rows as "person product date shops usual", with "silent", "seen" or "ended" where they are. */
async function rows(where = "true") {
  const { rows } = await pool.query<{ row: string }>(`
    SELECT concat_ws(' ', right(user_id::text, 1), subject, data->>'priceDate',
             (SELECT string_agg(concat_ws(':', shop->>'chain', shop->>'avgCents'), ',' ORDER BY place)
              FROM jsonb_array_elements(data->'shops') WITH ORDINALITY AS s(shop, place)),
             data->>'usualCents', CASE WHEN news_at IS NULL THEN 'silent' END,
             CASE WHEN seen_at IS NOT NULL THEN 'seen' END, CASE WHEN ended_at IS NOT NULL THEN 'ended' END) AS row
    FROM app.notification WHERE ${where} ORDER BY created_at, user_id, subject`);

  return rows.map(({ row }) => row);
}

const news = () => rows("news_at IS NOT NULL");

async function day(date: string, cents?: number | null, time?: string) {
  if (cents !== undefined) await price(11, date, cents);
  await version(date, time);

  return findAlerts(pool);
}

describe("findAlerts", () => {
  it("leaves the rows of saved cards to the backend that writes them", async () => {
    await pool.query(`
      INSERT INTO app.notification (user_id, kind, subject, data, created_at, news_at)
      SELECT user_id, 'CARD_EXPIRY', 'card:2026-12-31', '{"cardName": "Poklon"}', now(), now() FROM app.watchlist_item`);
    const card = "SELECT * FROM app.notification WHERE kind = 'CARD_EXPIRY'";
    const before = await pool.query(card);

    await day("2026-12-02", 240);
    await day("2026-12-03", 300);

    expect(before.rows).toHaveLength(1);
    expect((await pool.query(card)).rows).toEqual(before.rows);
  });

  it("finds a drop once, with the product's name, size and whether the shop declared a sale", async () => {
    // The sale has to be read from the price groups alone.
    await pool.query("DELETE FROM prices.current_price");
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

    const found = await pool.query("SELECT kind, data FROM app.notification");
    expect(found.rows).toEqual([
      {
        kind: "PRICE_DROP",
        data: {
          name: "Mlijeko",
          sizeAmount: 1,
          sizeUnit: "l",
          usualCents: 300,
          priceDate: "2026-12-02",
          shops: [
            { chain: "konzum", avgCents: 240, lowestCents: 240, isSale: true },
          ],
        },
      },
    ]);
  });

  it("marks a cheaper shop without a declared sale as not on sale", async () => {
    await pool.query(
      "UPDATE prices.current_price SET special_cents = NULL WHERE chain_product_id = 11",
    );
    await groupPrices(pool);
    await day("2026-12-02", 240);

    const { rows } = await pool.query<{ shops: unknown }>(
      "SELECT data->'shops' AS shops FROM app.notification",
    );

    expect(rows).toEqual([
      {
        shops: [
          { chain: "konzum", avgCents: 240, lowestCents: 240, isSale: false },
        ],
      },
    ]);
  });

  it("makes a deeper drop new again in the same row, for the bell and for push", async () => {
    await day("2026-12-02", 240);
    await pool.query(
      "UPDATE app.notification SET seen_at = now(), pushed_on = '2026-12-02'",
    );
    await day("2026-12-02", 200, "20:00");

    expect(await rows()).toEqual([`1 ${MILK} 2026-12-02 konzum:200 300`]);
    expect(await rows("pushed_on IS NOT NULL")).toEqual([]);
  });

  it("refreshes the prices of a running offer and adds a shop that joins, without news", async () => {
    await day("2026-12-02", 240);
    await pool.query("UPDATE app.notification SET seen_at = now()");
    await price(12, "2026-12-03", 250);
    await day("2026-12-03", 238);

    expect(await rows()).toEqual([
      `1 ${MILK} 2026-12-03 konzum:238,spar:250 300 seen`,
    ]);
  });

  it("closes the row when the offer ends, and opens a silent one when it is soon back", async () => {
    await day("2026-12-02", 240);
    await day("2026-12-03", 300);
    expect(await rows()).toEqual([`1 ${MILK} 2026-12-02 konzum:240 300 ended`]);

    await day("2026-12-04", 240);
    expect(await rows("ended_at IS NULL")).toEqual([
      `1 ${MILK} 2026-12-04 konzum:240 300 silent`,
    ]);

    // Back within the week, but 5% under the last alert.
    await day("2026-12-05", 300);
    await day("2026-12-06", 220);
    expect(await rows("ended_at IS NULL")).toEqual([
      `1 ${MILK} 2026-12-06 konzum:220 300`,
    ]);
  });

  it("shows no offer while every shop is sold out, and its return is not news", async () => {
    await pool.query("INSERT INTO app.pinned_store VALUES ($1, 'konzum')", [
      ANA,
    ]);
    await findAlerts(pool);
    await day("2026-12-02", 240);
    await day("2026-12-03", null);
    expect(await rows("ended_at IS NULL")).toEqual([]);

    await day("2026-12-12", 240);
    expect(await rows("ended_at IS NULL")).toEqual([
      `1 ${MILK} 2026-12-12 konzum:240 300 silent`,
    ]);
  });

  it("closes the row of a removed watch without waiting for new prices", async () => {
    await day("2026-12-02", 240);
    await pool.query("UPDATE app.watchlist_item SET deleted_at = now()");
    expect(await findAlerts(pool)).toBeNull();

    expect(await rows("ended_at IS NULL")).toEqual([]);
  });

  it("opens a row for an offer that already ran before there was a table for it", async () => {
    await day("2026-12-02", 240);
    await pool.query("DELETE FROM app.notification");
    await day("2026-12-03");

    expect(await rows()).toEqual([
      `1 ${MILK} 2026-12-03 konzum:240 300 silent`,
    ]);
  });

  it("moves a running offer silently to the new main key when barcodes are joined", async () => {
    await pool.query("UPDATE app.watchlist_item SET product_api_id = $1", [
      OLD_MILK,
    ]);
    await pool.query(
      "UPDATE prices.chain_product SET product_id = 2 WHERE id IN (11, 12)",
    );
    await findAlerts(pool);
    await day("2026-12-02", 240);
    await pool.query(
      "INSERT INTO catalogue.product_link (member_key, product_key, method, from_day) VALUES ($1, $2, 'owner', '2026-12-01')",
      [OLD_MILK, MILK],
    );
    await findAlerts(pool);

    expect(await rows()).toEqual([
      `1 ${OLD_MILK} 2026-12-02 konzum:240 300 ended`,
      `1 ${MILK} 2026-12-02 konzum:240 300 silent`,
    ]);
  });

  it("keeps a seen offer seen when the rule or the pinned stores change", async () => {
    await day("2026-12-02", 240);
    await pool.query("UPDATE app.notification SET seen_at = now()");
    await pool.query("UPDATE app.watchlist_item SET threshold_value = 5");
    await findAlerts(pool);
    expect(await rows()).toEqual([`1 ${MILK} 2026-12-02 konzum:240 300 seen`]);

    await pool.query("INSERT INTO app.pinned_store VALUES ($1, 'spar')", [ANA]);
    await findAlerts(pool);
    expect(await rows("ended_at IS NULL")).toEqual([]);
  });

  it("looks only at the pinned stores, and starts again silently when they change", async () => {
    await pool.query("INSERT INTO app.pinned_store VALUES ($1, 'spar')", [ANA]);
    await price(11, "2026-12-02", 240);
    await version("2026-12-02");
    await findAlerts(pool);
    expect(await news()).toEqual([]);

    await pool.query("DELETE FROM app.pinned_store");
    await version("2026-12-03");
    await findAlerts(pool);
    expect(await news()).toEqual([]);
  });

  it("tells a watch made after a run about a drop in the day's next version", async () => {
    await watch(IVO, MILK);
    await findAlerts(pool);
    await price(11, "2026-12-01", 240);
    await version("2026-12-01", "11:00");
    await findAlerts(pool);

    expect(await news()).toEqual([
      `1 ${MILK} 2026-12-01 konzum:240 300`,
      `2 ${MILK} 2026-12-01 konzum:240 300`,
    ]);
  });

  it("tells a watch made while that version was importing too", async () => {
    await price(11, "2026-12-01", 240);
    await watch(IVO, MILK);
    await version("2026-12-01", "11:00");
    await findAlerts(pool);

    expect(await news()).toHaveLength(2);
  });

  it("says nothing about an offer that already ran when the watch was made", async () => {
    await price(11, "2026-12-02", 240);
    await version("2026-12-02");
    await findAlerts(pool);
    await watch(IVO, MILK);
    await findAlerts(pool);
    await version("2026-12-03");
    await findAlerts(pool);

    expect(await news()).toEqual([`1 ${MILK} 2026-12-03 konzum:240 300`]);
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

    expect(await news()).toHaveLength(1);
  });

  it("catches up after days without a run", async () => {
    await price(11, "2026-12-03", 240);
    await version("2026-12-06");
    await findAlerts(pool);

    expect(await news()).toEqual([`1 ${MILK} 2026-12-06 konzum:240 300`]);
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

  it("tries again when a person marks the row seen while a run is writing", async () => {
    await day("2026-12-02", 240);
    const person = await pool.connect();

    try {
      await person.query("BEGIN");
      await person.query("UPDATE app.notification SET seen_at = now()");
      const run = day("2026-12-03", 238);

      await vi.waitFor(
        async () =>
          expect(
            (
              await pool.query(
                "SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock'",
              )
            ).rowCount,
          ).toBe(1),
        { timeout: 5_000 },
      );
      await person.query("COMMIT");

      expect(await run).toMatchObject({ date: "2026-12-03" });
    } finally {
      // Closes the connection, so a failed wait leaves no open transaction behind.
      person.release(true);
    }

    expect(await rows()).toEqual([`1 ${MILK} 2026-12-03 konzum:238 300 seen`]);
  });

  it("keeps nothing of a deleted account, and an ended row for 90 days", async () => {
    await watch(IVO, MILK);
    await day("2026-12-02", 240);
    await pool.query(
      "UPDATE app.app_user SET deleted_at = now() WHERE id = $1",
      [IVO],
    );
    await day("2026-12-03", 300);
    expect(await rows()).toEqual([`1 ${MILK} 2026-12-02 konzum:240 300 ended`]);

    const age = (days: number) =>
      pool.query(
        "UPDATE app.notification SET ended_at = now() - make_interval(days => $1)",
        [days],
      );

    await age(89);
    await findAlerts(pool);
    expect(await rows()).toHaveLength(1);

    await age(91);
    await findAlerts(pool);
    expect(await rows()).toEqual([]);
    expect(
      (await pool.query("SELECT DISTINCT user_id FROM app.watch_state")).rows,
    ).toEqual([{ user_id: ANA }]);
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
