import { readFile } from "node:fs/promises";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";

import { startPricesDatabase } from "../../test/postgres.js";
import { findAlerts } from "../alerts/find-alerts.js";

import { sendDue } from "./send-due.js";

const ANA = "00000000-0000-0000-0000-000000000001";
const MILK = "3850000000015";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

// Milk at 3.00 in Konzum for months, watched by Ana, who has push on one phone.
beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
  await pool.query(`
    CREATE SCHEMA app;
    CREATE TABLE app.app_user (id uuid PRIMARY KEY, deleted_at timestamp);
    CREATE TABLE app.pinned_store (user_id uuid, store_name text);
    CREATE TABLE app.watchlist_item (user_id uuid, product_api_id text, watch_type text, threshold_value float8, deleted_at timestamp);`);

  for (const file of [
    "V38__price_alerts.sql",
    "V39__one_table_for_all_messages.sql",
    "V44__push_notifications.sql",
    "V49__push_tried_again.sql",
  ]) {
    const migration = new URL(
      `../../../backend/src/main/resources/db/migration/${file}`,
      import.meta.url,
    );

    await pool.query(await readFile(migration, "utf8"));
  }

  await pool.query(`
    INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES (1, 'konzum', '2026-01-01');
    INSERT INTO prices.product (id, key) OVERRIDING SYSTEM VALUE VALUES (1, '${MILK}');
    INSERT INTO prices.chain_product (id, chain_id, code, product_id, first_seen) OVERRIDING SYSTEM VALUE VALUES (11, 1, 'm', 1, '2026-01-01');
    INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, special_cents, changed_on) VALUES (11, 1, 300, NULL, '2026-01-01');
    INSERT INTO prices.search_product (key, name, chain_ids, stores, min_cents, folded_name, document, type_sure, variants, size_amount, size_unit)
      VALUES ('${MILK}', 'Mlijeko', '{1}', 1, 300, 'mlijeko', '', false, '{}', 1, 'l');
    INSERT INTO app.app_user (id) VALUES ('${ANA}');
    INSERT INTO app.watchlist_item VALUES ('${ANA}', '${MILK}', 'PERCENTAGE', 10, NULL);
    INSERT INTO app.push_subscription (id, user_id, endpoint, p256dh, auth, locale, created_at, last_seen_at)
      VALUES (gen_random_uuid(), '${ANA}', 'phone', 'key', 'auth', 'hr', now(), now());`);
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

async function pricesArrive(date: string, cents: number) {
  await pool.query(
    `INSERT INTO prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores)
     VALUES (11, $1, $2, $2, $2, 1)`,
    [date, cents],
  );
  await pool.query(
    "INSERT INTO prices.archive_version (data_date, updated, size, imported_at, chains) VALUES ($1::date, $1::date + interval '9 hours', 1, now(), '[]')",
    [date],
  );
  await findAlerts(pool);
}

it("turns a lower price into a message that names the product, the shop and both prices", async () => {
  await pricesArrive("2026-01-01", 300);
  await pricesArrive("2026-12-23", 300);
  await pricesArrive("2026-12-24", 240);
  // The worker stamps news with the clock of the database, and this test sends on a day of its own.
  await pool.query(
    "UPDATE app.notification SET news_at = '2026-12-24 09:10' WHERE news_at IS NOT NULL",
  );

  const messages: { title: string; body: string }[] = [];
  const counts = await sendDue(pool, {
    site: "https://pingai.example",
    now: new Date("2026-12-24T14:04:00+01:00"),
    async deliver(_, payload) {
      const { notification } = JSON.parse(payload) as {
        notification: { title: string; body: string };
      };
      messages.push(notification);
      return "delivered";
    },
  });

  expect(counts).toMatchObject({ people: 1, delivered: 1 });
  expect(messages).toHaveLength(1);
  expect(messages[0]!.title).toContain("Mlijeko");
  expect(messages[0]!.body).toMatch(/Konzum.*2,40.*3,00/s);
});
