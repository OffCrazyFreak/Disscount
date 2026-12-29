import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startPricesDatabase } from "../../test/postgres.js";
import { createPinRepository, readStores } from "./pin-repository.js";
import { seedPins } from "./seed-pins.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

// Two stores the seed file pins, one whose address changed since the export, and one it does not know.
beforeEach(async () => {
  await pool.query("TRUNCATE prices.store, prices.chain CASCADE");
  await pool.query(`
    INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES (1, 'bipa', '2026-01-01'), (2, 'kaufland', '2026-01-01');
    INSERT INTO prices.store (chain_id, code, address, city, first_seen) VALUES
      (1, 'P-7102', 'Dubrava 47', 'Zagreb', '2026-01-01'),
      (1, 'P-7104', 'Ilica 1', 'Zagreb', '2026-01-01'),
      (1, 'P-9999', 'Nova 1', 'Zagreb', '2026-01-01'),
      (2, '1030', 'Moved 2', 'Karlovac', '2026-01-01');
  `);
});

async function store(code: string) {
  return (await readStores(pool)).find((row) => row.code === code)!;
}

const LOCATOR = {
  lat: 45.8,
  lon: 16,
  source: "chain_locator",
  precision: "building",
} as const;

describe("seedPins", () => {
  it("pins only stores whose address still matches the export, once", async () => {
    expect(await seedPins(pool)).toBe(1);
    expect(await store("P-7102")).toMatchObject({
      lat: 45.8285421,
      lon: 16.0507463,
      pinSource: "upstream",
      pinAddress: "Dubrava 47",
    });
    expect((await store("P-7104")).lat).toBeNull();
    expect(await seedPins(pool)).toBe(0);
  });

  it("keeps a store's phone even where its pin waits for a lookup", async () => {
    await seedPins(pool);

    const phone = await pool.query<{
      phone: string | null;
      lat: number | null;
    }>("SELECT phone, lat FROM prices.store WHERE code = '1030'");

    expect(phone.rows[0]).toEqual({ phone: "+385800223223", lat: null });
  });
});

describe("createPinRepository", () => {
  it("never lets a source overwrite a hand-placed pin", async () => {
    const repository = createPinRepository(pool);
    const target = { chain: "bipa", code: "P-9999", address: "Nova 1" };

    await repository.save(target, { ...LOCATOR, source: "manual" });
    await repository.save(target, { ...LOCATOR, lat: 45.1 });
    await repository.recordFailedAttempt("bipa", "P-9999");

    expect(await store("P-9999")).toMatchObject({
      lat: 45.8,
      pinSource: "manual",
    });
  });

  it("clears a pin no source finds again and waits a week, until the pin is cleared on purpose", async () => {
    const repository = createPinRepository(pool);

    await repository.save(
      { chain: "bipa", code: "P-9999", address: "Nova 1" },
      LOCATOR,
    );
    await repository.recordFailedAttempt("bipa", "P-9999");

    expect(await store("P-9999")).toMatchObject({
      lat: null,
      pinSource: null,
      pinAddress: null,
    });
    expect((await store("P-9999")).lastAttemptAt).not.toBeNull();

    await repository.save(
      { chain: "bipa", code: "P-9999", address: "Nova 1" },
      LOCATOR,
    );
    await repository.clearPin("bipa", "P-9999");

    expect(await store("P-9999")).toMatchObject({
      lat: null,
      lastAttemptAt: null,
    });
  });

  it("records a Geoapify miss apart from the attempt", async () => {
    await createPinRepository(pool).recordGeoapifyMiss("bipa", "P-9999");

    expect(await store("P-9999")).toMatchObject({ lastAttemptAt: null });
    expect((await store("P-9999")).geoapifyMissedAt).not.toBeNull();
  });

  it("replaces and clears a phone, but not after the store moved", async () => {
    const { savePhone } = createPinRepository(pool);
    const target = await store("P-9999");

    expect(await savePhone(target, "+38511111111")).toBe(true);
    expect(await savePhone(target, "+38512222222")).toBe(true);
    expect(await savePhone(target, "+38512222222")).toBe(false);
    expect((await store("P-9999")).phone).toBe("+38512222222");

    expect(await savePhone(target, null)).toBe(true);
    expect((await store("P-9999")).phone).toBeNull();

    expect(
      await savePhone({ ...target, address: "Stara 1" }, "+38513333333"),
    ).toBe(false);
  });

  it("refuses half a pin", async () => {
    await expect(
      pool.query("UPDATE prices.store SET lat = 45 WHERE code = 'P-9999'"),
    ).rejects.toThrow(/ck_store_pin_whole/);
  });
});
