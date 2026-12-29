import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliDecompressSync } from "node:zlib";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";

import { fixtureArchive } from "../../test/archive.js";
import { applyPatch } from "../../test/apply-patch.js";
import { decodePrices } from "../../test/decode-prices.js";
import { startPricesDatabase } from "../../test/postgres.js";
import { archiveVersion, runDeps } from "../../test/run-deps.js";
import { runOnce } from "../run.js";

import { publishManifest, removeOldFiles } from "./file-store.js";
import type { FileEntry, IManifest } from "./manifest.js";
import { namesFile } from "./names.js";
import { writeOfflineFiles } from "./write-offline-files.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
let workDir: string;
let offlineDir: string;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
  workDir = await mkdtemp(join(tmpdir(), "worker-offline-"));
  offlineDir = await mkdtemp(join(tmpdir(), "offline-files-"));
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
  await rm(workDir, { recursive: true, force: true });
  await rm(offlineDir, { recursive: true, force: true });
}, 60_000);

async function importAndWrite(date: string, fixture: "day1" | "day2") {
  await runOnce(
    runDeps({
      pool,
      workDir,
      today: date,
      archives: [archiveVersion(date)],
      zip: await fixtureArchive(fixture),
    }),
  );
  await pool.query(
    "UPDATE prices.store SET lat = 45.81, lon = 15.98, pin_source = 'manual' WHERE lat IS NULL",
  );

  return writeOfflineFiles({
    pool,
    workDir,
    offlineDir,
    now: new Date(`${date}T10:40:00Z`),
  });
}

async function manifest() {
  return JSON.parse(
    await readFile(join(offlineDir, "manifest-1.json"), "utf8"),
  ) as IManifest;
}

async function unpackedFile(name: string) {
  return brotliDecompressSync(await readFile(join(offlineDir, name)));
}

function unpacked([name]: FileEntry) {
  return unpackedFile(name);
}

// What a store asks for a product online, which the files must repeat.
async function shownOnline() {
  const result = await pool.query<{ line: string }>(`
    SELECT concat_ws(' ', c.code, (SELECT max(data_date) FROM prices.chain_day d WHERE d.chain_id = c.id), s.code,
                     cp.product_id, p.price_cents, coalesce(nullif(p.special_cents, 0)::text, '-')) AS line
    FROM prices.current_price p
    JOIN prices.store s ON s.id = p.store_id
    JOIN prices.chain c ON c.id = s.chain_id
    JOIN prices.chain_product cp ON cp.id = p.chain_product_id
    WHERE p.available IS DISTINCT FROM false`);

  return result.rows.map(({ line }) => line).sort();
}

it("holds the prices shown online, day after day, and names every product", async () => {
  expect(await importAndWrite("2026-12-01", "day1")).toBe(true);

  const first = await manifest();
  const square = Object.keys(first.squares)[0]!;

  expect(square).toBe("458_114");
  expect(
    decodePrices(await unpacked(first.squares[square]!.prices)).sort(),
  ).toEqual(await shownOnline());

  expect(await importAndWrite("2026-12-02", "day2")).toBe(true);

  const second = await manifest();
  const lines = decodePrices(await unpacked(second.squares[square]!.prices));

  expect(lines.sort()).toEqual(await shownOnline());

  // A phone that holds the first day's file gets the second one from the change alone, where that is smaller.
  const { prices } = second.squares[square]!;
  const old = first.squares[square]!.prices;
  const change = `${prices[0]}.${old[0]}`;

  if ((await readdir(offlineDir)).includes(change)) {
    expect(applyPatch(await unpacked(old), await unpackedFile(change))).toEqual(
      new Uint8Array(await unpacked(prices)),
    );
  }

  // No new import runs after the worker loses its local volume.
  const emptyWork = join(workDir, "new-volume");
  const emptyOutput = join(offlineDir, "new-volume");
  await writeOfflineFiles({
    pool,
    workDir: emptyWork,
    offlineDir: emptyOutput,
    now: new Date("2026-12-02T10:40:00Z"),
  });
  const rebuilt = JSON.parse(
    await readFile(join(emptyOutput, "manifest-1.json"), "utf8"),
  ) as IManifest;
  expect(rebuilt.version).toBe(second.version);
  const bytes = await readFile(
    join(emptyOutput, rebuilt.squares[square]!.prices[0]),
  );
  expect(decodePrices(brotliDecompressSync(bytes)).sort()).toEqual(
    await shownOnline(),
  );

  const named = new Set<number>();

  for (const file of [second.names, second.squares[square]!.names]) {
    let id = 0;

    if (!file) continue;
    for (const line of (await unpacked(file)).toString().split("\n")) {
      if (line) named.add((id += Number(line.split("\t")[0])));
    }
  }

  for (const line of lines) {
    expect(named).toContain(Number(line.split(" ")[3]));
  }
}, 60_000);

it("finds a product by its other barcode too, in byte order", async () => {
  const { rows } = await pool.query<{ id: number; key: string }>(
    "INSERT INTO prices.product (key) VALUES ('99999998') RETURNING id, key",
  );
  const { id, key } = rows[0]!;

  await pool.query(
    `INSERT INTO catalogue.product_link (member_key, product_key, method, from_day)
     VALUES ('88888888', $1, 'owner', '2026-12-01')`,
    [key],
  );

  const lines = new TextDecoder()
    .decode(await namesFile(pool, [id]))
    .split("\n")
    .map((line) => line.split("\t"));

  expect(lines[0]).toEqual([String(id), "88888888", "", key]);
  expect(lines[1]!.slice(0, 2)).toEqual(["0", key]);
});

it("drops a file a week after the last list that named it, but never a published one", async () => {
  const dir = await mkdtemp(join(offlineDir, "sweep-"));

  function listed(day: string, file: string) {
    return {
      writtenAt: `${day}T10:00:00.000Z`,
      names: [file, 1],
      squares: {},
    } as unknown as IManifest;
  }

  const [older, newer, stray] = ["o", "n", "s"].map((letter) =>
    letter.repeat(22),
  ) as [string, string, string];

  const change = `${newer}.${older}`;
  const oldChange = `${older}.${stray}`;

  for (const file of [
    older,
    newer,
    stray,
    `${stray}.part`,
    change,
    oldChange,
  ]) {
    await writeFile(join(dir, file), "");
  }
  await publishManifest(dir, listed("2026-12-01", older));
  await publishManifest(dir, listed("2026-12-02", newer));

  await removeOldFiles(dir, new Date("2026-12-05T10:00:00Z"));
  expect((await readdir(dir)).sort()).toEqual(
    ["history", "manifest-1.json", newer, older, change].sort(),
  );

  await removeOldFiles(dir, new Date("2026-12-20T10:00:00Z"));
  expect((await readdir(dir)).sort()).toEqual(
    ["history", "manifest-1.json", newer, change].sort(),
  );
});
