import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startPricesDatabase } from "../../test/postgres.js";

import { linkCandidates, nameSimilarity } from "./link-candidates.js";
import { reviewedPairs, syncLinks } from "./links.js";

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
    "TRUNCATE catalogue.product_link, prices.chain_product, prices.product, prices.chain CASCADE",
  );
});

function same(member: string, product: string) {
  return {
    member,
    product,
    verdict: "same" as const,
    method: "builder" as const,
    score: null,
    fromDay: "2026-12-12",
    note: null,
  };
}

async function withClient<T>(work: (client: pg.PoolClient) => Promise<T>) {
  const client = await pool.connect();

  try {
    return await work(client);
  } finally {
    client.release();
  }
}

async function links(): Promise<string[]> {
  const result = await pool.query<{ row: string }>(
    "SELECT member_key || ' ' || product_key AS row FROM catalogue.current_link ORDER BY 1",
  );

  return result.rows.map(({ row }) => row);
}

describe("the verdict file", () => {
  it("links what it says, changes nothing on a second sync, moves a link and ends one it calls apart", async () => {
    const first = [
      same("3850000000001", "3850000000002"),
      same("a:1", "3850000000002"),
    ];

    expect(await withClient((c) => syncLinks(c, first))).toEqual({
      linked: 2,
      ended: 0,
      blocked: [],
    });
    expect(await withClient((c) => syncLinks(c, first))).toEqual({
      linked: 0,
      ended: 0,
      blocked: [],
    });
    expect(await links()).toEqual([
      "3850000000001 3850000000002",
      "a:1 3850000000002",
    ]);

    const moved = [
      same("3850000000001", "3850000000003"),
      { ...same("a:1", "3850000000002"), verdict: "apart" as const },
    ];

    expect(await withClient((c) => syncLinks(c, moved))).toEqual({
      linked: 1,
      ended: 1,
      blocked: [],
    });
    expect(await links()).toEqual(["3850000000001 3850000000003"]);
    expect(await withClient((c) => syncLinks(c, []))).toEqual({
      linked: 0,
      ended: 0,
      blocked: [],
    });
    expect(await links()).toEqual(["3850000000001 3850000000003"]);
  });

  it("follows a main key the database already moved to a newer one, and leaves the pair alone afterwards", async () => {
    await withClient((c) => syncLinks(c, [same("b:1", "d:1")]));

    const file = [same("a:1", "b:1"), same("e:1", "f:1")];

    expect(await withClient((c) => syncLinks(c, file))).toEqual({
      linked: 2,
      ended: 0,
      blocked: [],
    });
    expect(await links()).toEqual(["a:1 d:1", "b:1 d:1", "e:1 f:1"]);
    expect(await withClient((c) => syncLinks(c, file))).toEqual({
      linked: 0,
      ended: 0,
      blocked: [],
    });
  });

  it("orders moves so a member leaves before its old main key becomes a member", async () => {
    await withClient((c) => syncLinks(c, [same("a:1", "b:1")]));

    expect(
      await withClient((c) =>
        syncLinks(c, [same("b:1", "d:1"), same("a:1", "c:1")]),
      ),
    ).toEqual({ linked: 3, ended: 0, blocked: [] });
    expect(await links()).toEqual(["a:1 c:1", "b:1 d:1"]);
  });

  it("takes a main key's members along when the main key is linked onwards", async () => {
    await withClient((c) => syncLinks(c, [same("x:1", "a:1")]));

    expect(await withClient((c) => syncLinks(c, [same("a:1", "c:1")]))).toEqual(
      { linked: 2, ended: 0, blocked: [] },
    );
    expect(await links()).toEqual(["a:1 c:1", "x:1 c:1"]);
  });

  it("ends an apart pair that later moved to one newer main key, and keeps it ended", async () => {
    await withClient((c) =>
      syncLinks(c, [same("a:1", "d:1"), same("b:1", "d:1")]),
    );

    const file = [
      { ...same("a:1", "b:1"), verdict: "apart" as const },
      same("a:1", "d:1"),
    ];

    expect(await withClient((c) => syncLinks(c, file))).toEqual({
      linked: 0,
      ended: 1,
      blocked: ["a:1 -> d:1"],
    });
    expect(await withClient((c) => syncLinks(c, file))).toEqual({
      linked: 0,
      ended: 0,
      blocked: ["a:1 -> d:1"],
    });
    expect(await links()).toEqual(["b:1 d:1"]);
  });

  it("swaps two members of apart groups once their old pairs are called apart too", async () => {
    await withClient((c) =>
      syncLinks(c, [same("a:1", "b:1"), same("c:1", "d:1")]),
    );

    const apart = (member: string, product: string) => ({
      ...same(member, product),
      verdict: "apart" as const,
    });
    const swapped = [
      apart("a:1", "c:1"),
      apart("a:1", "b:1"),
      apart("c:1", "d:1"),
      same("a:1", "d:1"),
      same("c:1", "b:1"),
    ];

    await withClient((c) => syncLinks(c, swapped));

    expect(await links()).toEqual(["a:1 d:1", "c:1 b:1"]);
  });

  it("marks the search stale when a link changes, so an idle run rebuilds it", async () => {
    await pool.query("UPDATE prices.search_state SET rebuilt_at = now()");
    await withClient((c) => syncLinks(c, [same("a:1", "b:1")]));

    const state = await pool.query<{ stale: boolean }>(
      "SELECT rebuilt_at = '-infinity' AS stale FROM prices.search_state",
    );

    expect(state.rows[0]?.stale).toBe(true);
  });

  it("accepts the shipped verdict file", async () => {
    await expect(withClient((c) => syncLinks(c))).resolves.toMatchObject({
      blocked: [],
    });
  });

  it("refuses a file that chains links or calls one pair both same and apart, and writes nothing", async () => {
    await expect(
      withClient((c) => syncLinks(c, [same("a:1", "a:2"), same("a:2", "a:3")])),
    ).rejects.toThrow(/link to the main key/);
    await expect(
      withClient((c) =>
        syncLinks(c, [
          same("a:1", "a:2"),
          { ...same("a:2", "a:1"), verdict: "apart" },
        ]),
      ),
    ).rejects.toThrow(/both same and apart/);
    expect(await links()).toEqual([]);
  });
});

describe("the candidate report", () => {
  beforeEach(async () => {
    await pool.query(`
      INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES (1, 'konzum', '2026-01-01');
      INSERT INTO prices.product (id, key) OVERRIDING SYSTEM VALUE VALUES
        (1, '3850000000001'), (2, '3850000000002'), (3, '3850000000003'), (4, '3850000000004');
      INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, name, first_seen, replaced_on) VALUES
        (1, '10', 1, '3850000000001', 'MLIJEKO 1L', '2026-01-01', '2026-12-01'),
        (1, '10', 2, '3850000000002', 'Mlijeko 1 l', '2026-12-01', NULL),
        (1, '20', 3, '3850000000003', 'KAVA 250G', '2026-01-01', '2026-12-02'),
        (1, '20', 4, '3850000000004', 'KAVA 250G', '2026-12-02', NULL),
        (1, '30', 4, '3850000000004', 'KAVA 250G', '2026-01-01', NULL);
    `);
  });

  it("offers a switched code whose old barcode no chain lists, best names first, and drops reviewed pairs", async () => {
    const all = await withClient((c) => linkCandidates(c, new Set()));

    expect(all.map((c) => [c.member, c.product, c.similarity])).toEqual([
      ["3850000000003", "3850000000004", 1],
      ["3850000000001", "3850000000002", 0.25],
    ]);

    const reviewed = reviewedPairs([
      { ...same("3850000000004", "3850000000003"), verdict: "apart" },
    ]);

    expect(
      (await withClient((c) => linkCandidates(c, reviewed))).map(
        (c) => c.member,
      ),
    ).toEqual(["3850000000001"]);
  });

  it("drops a member that is already linked", async () => {
    await withClient((c) =>
      syncLinks(c, [same("3850000000001", "3850000000002")]),
    );

    expect(
      (await withClient((c) => linkCandidates(c, new Set()))).map(
        (c) => c.member,
      ),
    ).toEqual(["3850000000003"]);
  });
});

describe("nameSimilarity", () => {
  it("folds case and diacritics before comparing words", () => {
    expect(nameSimilarity("ČOKOLADA Đ 100g", "cokolada d 100G")).toBe(1);
    expect(nameSimilarity(null, "")).toBe(0);
  });
});
