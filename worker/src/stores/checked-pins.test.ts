import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startPricesDatabase } from "../../test/postgres.js";
import {
  applyCheckedPins,
  readCheckedStores,
  type ICheckedStore,
} from "./checked-pins.js";
import { sanitizeCoordinates } from "./croatia-bounds.js";
import { createPinRepository, readStores } from "./pin-repository.js";
import { PIN_HOLDS } from "./pin-holds.js";
import { PIN_OVERRIDES } from "./pin-overrides.js";
import { storeKey } from "./store-key.js";
import { applyPinLists } from "./sync/apply-pin-lists.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

// A Müller store with no address, and three NTL stores the price file does address.
beforeEach(async () => {
  await pool.query("TRUNCATE prices.store, prices.chain CASCADE");
  await pool.query(`
    INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES (1, 'mueller', '2026-01-01'), (2, 'ntl', '2026-01-01');
    INSERT INTO prices.store (chain_id, code, address, city, first_seen) VALUES
      (1, '4967', NULL, NULL, '2026-01-01'),
      (2, '1', 'Ilica 1', 'Zagreb', '2026-01-01'),
      (2, '2', 'Ilica 2', 'Zagreb', '2026-01-01'),
      (2, '3', 'Moved 3', 'Zagreb', '2026-01-01');
  `);
});

function checked(
  chain: string,
  code: string,
  address: string,
  source: "chain_locator" | "nominatim" = "chain_locator",
): ICheckedStore {
  return {
    chain,
    code,
    pin: { lat: 45.8, lon: 16, source },
    address,
    city: "Rijeka",
    zipcode: "51000",
  };
}

async function store(code: string) {
  return (await readStores(pool)).find((row) => row.code === code)!;
}

describe("applyCheckedPins", () => {
  it("fills a missing address, pins the store and then has nothing left to do", async () => {
    const rows = [checked("mueller", "4967", "Zvonimirova 3")];

    expect(await applyCheckedPins(pool, rows)).toBe(1);
    expect(await store("4967")).toMatchObject({
      address: "Zvonimirova 3",
      city: "Rijeka",
      zipcode: "51000",
      lat: 45.8,
      pinSource: "chain_locator",
      pinAddress: "Zvonimirova 3",
    });
    expect(await applyCheckedPins(pool, rows)).toBe(0);
  });

  it("keeps the chain's own address and skips a store that has moved since the check", async () => {
    expect(await applyCheckedPins(pool, [checked("ntl", "3", "Ilica 3")])).toBe(
      0,
    );
    expect(await store("3")).toMatchObject({
      address: "Moved 3",
      city: "Zagreb",
      lat: null,
    });
  });

  it("replaces a geocoder's guess but not a register or hand-placed pin", async () => {
    const repository = createPinRepository(pool);
    const old = { lat: 45.1, lon: 15, precision: "building" } as const;

    await repository.save(
      { chain: "ntl", code: "1", address: "Ilica 1" },
      { ...old, source: "geoapify" },
    );
    await repository.save(
      { chain: "ntl", code: "2", address: "Ilica 2" },
      { ...old, source: "dgu" },
    );

    const rows = [
      checked("ntl", "1", "Ilica 1", "nominatim"),
      checked("ntl", "2", "Ilica 2"),
    ];

    expect(await applyCheckedPins(pool, rows)).toBe(1);
    expect(await store("1")).toMatchObject({
      lat: 45.8,
      pinSource: "nominatim",
    });
    expect(await store("2")).toMatchObject({ lat: 45.1, pinSource: "dgu" });
    expect(await applyCheckedPins(pool, rows)).toBe(0);
  });
});

describe("the shipped checked stores", () => {
  it("give each store an address and at most one pin rule", async () => {
    const rows = await readCheckedStores();
    const keys = rows.map((row) => storeKey(row.chain, row.code));

    expect(rows.length).toBe(287);
    expect(new Set(keys).size).toBe(rows.length);
    expect(
      rows.filter(({ chain, code, pin }) => {
        const key = storeKey(chain, code);
        return PIN_HOLDS.has(key) || (pin !== null && PIN_OVERRIDES.has(key));
      }),
    ).toEqual([]);
    expect(rows.filter((row) => !row.address)).toEqual([]);
    expect(
      rows.filter(
        ({ pin }) =>
          pin &&
          (!sanitizeCoordinates(pin.lat, pin.lon) ||
            !["chain_locator", "dgu", "nominatim"].includes(pin.source)),
      ),
    ).toEqual([]);
  });

  it("fills the Blato address before applying the verified Müller pin", async () => {
    await pool.query(
      "INSERT INTO prices.store (chain_id, code, first_seen) VALUES (1, '5033', '2026-01-01')",
    );

    await applyCheckedPins(pool, await readCheckedStores());
    await applyPinLists(await readStores(pool), createPinRepository(pool));

    expect(await store("5033")).toMatchObject({
      address: "Ulica 31/2",
      city: "Blato",
      zipcode: "20271",
      lat: 42.9381334,
      lon: 16.7901269,
      pinSource: "manual",
    });
  });
});
