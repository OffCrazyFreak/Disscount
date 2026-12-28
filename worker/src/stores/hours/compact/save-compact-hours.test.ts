import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startPricesDatabase } from "../../../../test/postgres.js";
import { saveCompactHours } from "./save-compact-hours.js";

const NOW = new Date("2026-11-04T10:00:00Z");

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

beforeEach(async () => {
  await pool.query(
    `TRUNCATE prices.store_hours, prices.store_hours_overlay, prices.store_hours_job, prices.store_hours_compact`,
  );
});

async function saved() {
  const result = await pool.query("SELECT * FROM prices.store_hours_compact");
  const row = result.rows[0];

  return row && { ...row, body: JSON.parse(row.body) };
}

describe("saveCompactHours", () => {
  it("writes nothing before the first crawl", async () => {
    await saveCompactHours(pool, NOW);

    expect(await saved()).toBeUndefined();
  });

  it("shares weeks, keeps the latest word per date and leaves out what the web app would refuse", async () => {
    const open = '[{"opens":"07:00","closes":"21:00"}]';
    const week = `[${Array(6).fill(open).join(",")},[]]`;

    await pool.query(
      `INSERT INTO prices.store_hours (chain_code, store_code, weekly, exceptions, source, check_url, link_status, verified_at)
       VALUES ('konzum', '1', $1, '[{"date":"2026-11-08","ranges":[]},{"date":"2026-10-01","ranges":[]}]', 'chain',
               'https://example.hr/1', 'ok', '2026-11-02T06:00:00Z'),
              ('konzum', '2', $1, '[]', 'chain', 'https://example.hr/2', 'broken', '2026-11-02T06:00:00Z'),
              ('konzum', '3', '[]', '[]', 'chain', NULL, NULL, '2026-11-02T06:00:00Z'),
              ('gone', '4', $1, '[]', 'chain', NULL, NULL, '2026-11-02T06:00:00Z'),
              ('gone', '5', $1, '[]', 'osm', NULL, NULL, '2026-11-02T06:00:00Z')`,
      [week],
    );
    await pool.query(
      `INSERT INTO prices.store_hours_overlay (chain_code, store_code, date, ranges, source, verified_at)
       VALUES ('konzum', '1', '2026-11-08', $1, 'chain', '2026-11-05T06:00:00Z'),
              ('konzum', '', '2026-11-15', '[]', 'chain', '2026-11-05T06:00:00Z')`,
      [open],
    );

    await saveCompactHours(pool, NOW);

    const range = [{ opens: "07:00", closes: "21:00" }];

    expect(await saved()).toMatchObject({
      complete: false,
      body: {
        baseDate: "2026-11-04",
        weeklyTemplates: [[range, range, range, range, range, range, []]],
        datedLists: [
          [],
          [
            [4, range, 1],
            [11, [], 1],
          ],
          [[11, [], 1]],
        ],
        verifiedTimes: ["2026-11-02T06:00:00.000Z", "2026-11-05T06:00:00.000Z"],
        checkUrls: ["https://example.hr/1", "https://trgovine.konzum.hr/"],
        stores: {
          "gone:5": [0, 0, 0, null, "osm", "dated"],
          "konzum:1": [0, 1, 0, 0, "chain", "dated"],
          "konzum:2": [0, 2, 0, 1, "chain", "dated"],
        },
        holidays: ["2026-11-18"],
        generatedAt: NOW.toISOString(),
        complete: false,
      },
    });
    expect(Object.keys((await saved()).body.stores)).toHaveLength(3);
  });

  it("replaces the row and says when a crawl has finished", async () => {
    await pool.query(
      `INSERT INTO prices.store_hours (chain_code, store_code, weekly, source, verified_at)
       VALUES ('konzum', '1', '[[],[],[],[],[],[],[]]', 'chain', now());`,
    );
    await saveCompactHours(pool, NOW);
    await pool.query(
      "INSERT INTO prices.store_hours_job (job, started_at, finished_at) VALUES ('template', now(), now())",
    );
    await saveCompactHours(pool, new Date("2026-11-05T10:00:00Z"));

    expect(await saved()).toMatchObject({
      complete: true,
      body: { baseDate: "2026-11-05", complete: true },
    });

    await pool.query("TRUNCATE prices.store_hours");
    await saveCompactHours(pool, NOW);

    expect(await saved()).toBeUndefined();
  });
});
