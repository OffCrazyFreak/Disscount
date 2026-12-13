import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startPricesDatabase } from "../../../../test/postgres.js";
import { createHoursRepository } from "./hours-repository.js";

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
    "TRUNCATE prices.store_hours, prices.store_hours_overlay, prices.store_hours_run",
  );
});

const STORE = { chain: "spar", code: "8401" };

function week(opens: string) {
  return {
    weekly: Array(7).fill([{ opens, closes: "21:00" }]),
    dated: [],
  };
}

async function row() {
  const result = await pool.query(
    "SELECT source, weekly, check_url, link_status, link_failures FROM prices.store_hours",
  );

  return result.rows[0];
}

describe("saveStoreHours", () => {
  it("lets a chain replace OpenStreetMap's hours but never the reverse", async () => {
    const repository = createHoursRepository(pool);

    await repository.saveStoreHours(
      STORE,
      week("08:00"),
      "osm",
      null,
      new Date(),
    );
    await repository.saveStoreHours(
      STORE,
      week("07:00"),
      "chain",
      null,
      new Date(),
    );
    await repository.saveStoreHours(
      STORE,
      week("09:00"),
      "osm",
      null,
      new Date(),
    );

    expect(await row()).toMatchObject({ source: "chain" });
    expect((await row()).weekly[0][0].opens).toBe("07:00");
  });

  it("forgets the link check only when the page changes", async () => {
    const repository = createHoursRepository(pool);

    await repository.saveStoreHours(
      STORE,
      week("07:00"),
      "chain",
      "https://a.hr/1",
      new Date(),
    );
    await repository.saveLinkStatus("https://a.hr/1", "broken");
    await repository.saveStoreHours(
      STORE,
      week("07:00"),
      "chain",
      "https://a.hr/1",
      new Date(),
    );

    expect(await row()).toMatchObject({
      link_status: "broken",
      link_failures: 1,
    });

    await repository.saveStoreHours(
      STORE,
      week("07:00"),
      "chain",
      "https://a.hr/2",
      new Date(),
    );

    expect(await row()).toMatchObject({ link_status: null, link_failures: 0 });
  });
});

describe("saveLinkStatus", () => {
  it("keeps a broken link broken while checks prove nothing", async () => {
    const repository = createHoursRepository(pool);

    await repository.saveStoreHours(
      STORE,
      week("07:00"),
      "chain",
      "https://a.hr/1",
      new Date(),
    );
    await repository.saveLinkStatus("https://a.hr/1", "broken");
    await repository.saveLinkStatus("https://a.hr/1", "unverified");

    expect(await row()).toMatchObject({
      link_status: "broken",
      link_failures: 2,
    });

    await repository.saveLinkStatus("https://a.hr/1", "ok");

    expect(await row()).toMatchObject({ link_status: "ok", link_failures: 0 });
  });
});

describe("recordRun", () => {
  it("keeps the last accepted count when a run is rejected", async () => {
    const repository = createHoursRepository(pool);

    await repository.recordRun("template", "spar", "accepted", 120);
    await repository.recordRun("template", "spar", "rejected", 10);

    expect(await repository.readAcceptedCount("template", "spar")).toBe(120);
    expect(await repository.readAcceptedCount("overlay", "spar")).toBeNull();
  });
});

describe("saveOverlay", () => {
  it("updates a day announced twice and drops days long past", async () => {
    const repository = createHoursRepository(pool);
    const sunday = (opens: string) => [
      { date: "2026-12-20", ranges: [{ opens, closes: "13:00" }] },
    ];

    await repository.saveOverlay(STORE, sunday("08:00"), new Date());
    await repository.saveOverlay(STORE, sunday("09:00"), new Date());

    const saved = await pool.query(
      "SELECT ranges FROM prices.store_hours_overlay",
    );

    expect(saved.rows).toEqual([
      { ranges: [{ opens: "09:00", closes: "13:00" }] },
    ]);

    await repository.deleteOverlaysBefore("2026-12-21");

    expect(
      (await pool.query("SELECT 1 FROM prices.store_hours_overlay")).rowCount,
    ).toBe(0);
  });
});
