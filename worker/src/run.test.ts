import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  utimes,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createMemoryStore } from "../test/memory-store.js";

import type { ArchiveVersion } from "./archive/list.js";
import { ledgerKey, type ILedgerEntry } from "./ledger.js";
import { runOnce } from "./run.js";

const FIXTURE = join(import.meta.dirname, "../test/fixtures/archive.zip");

const version: ArchiveVersion = {
  date: "2026-12-06",
  url: "https://example.test/2026-12-06.zip",
  size: 1292,
  updated: "2026-12-06T11:07:00+01:00",
};

let workDir: string;

beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), "worker-run-"));
});

afterEach(async () => {
  await rm(workDir, { recursive: true, force: true });
});

function deps(store = createMemoryStore(), archives = [version]) {
  return {
    store,
    workDir,
    now: () => new Date("2026-12-06T10:30:00Z"),
    fetchArchiveList: async () => archives,
    downloadArchive: async (_: ArchiveVersion, path: string) => {
      await copyFile(FIXTURE, path);
      return { path, etag: '"fixture"' };
    },
  };
}

describe("runOnce", () => {
  it("records every chain's files, row counts and repeated price rows in the ledger", async () => {
    const store = createMemoryStore();

    expect(await runOnce(deps(store))).toBe("imported");

    const entry = store.objects.get(ledgerKey(version)) as ILedgerEntry;

    expect(entry.etag).toBe('"fixture"');
    expect(entry.chains).toEqual([
      {
        chain: "alpha",
        rows: { stores: 2, products: 2, prices: 4 },
        storesWithPrices: 2,
        duplicatePriceRows: 1,
      },
      {
        chain: "beta",
        rows: { stores: 1, products: null, prices: 1 },
        storesWithPrices: 1,
        duplicatePriceRows: 0,
      },
    ]);
  });

  it("skips a version the ledger already has and leaves no files behind", async () => {
    const store = createMemoryStore();

    await runOnce(deps(store));
    expect(await runOnce(deps(store))).toBe("idle");
    expect(await readdir(workDir)).toEqual([]);
  });

  it("imports yesterday's late version and ignores older days", async () => {
    const store = createMemoryStore();
    const lateYesterday = {
      ...version,
      date: "2026-12-05",
      updated: "2026-12-05T20:07:00+01:00",
    };
    const older = {
      ...version,
      date: "2026-12-04",
      updated: "2026-12-04T20:07:00+01:00",
    };

    await runOnce(deps(store, [lateYesterday, older]));

    expect(store.objects.has(ledgerKey(lateYesterday))).toBe(true);
    expect(store.objects.has(ledgerKey(older))).toBe(false);
  });

  it("still imports today's version when yesterday's fails, then reports the failure", async () => {
    const store = createMemoryStore();
    const yesterday = {
      ...version,
      date: "2026-12-05",
      updated: "2026-12-05T20:07:00+01:00",
    };
    const failing = {
      ...deps(store, [yesterday, version]),
      downloadArchive: async (archive: ArchiveVersion, path: string) => {
        if (archive.date === yesterday.date) {
          throw new Error("broken archive");
        }

        await copyFile(FIXTURE, path);
        return { path, etag: null };
      },
    };

    await expect(runOnce(failing)).rejects.toThrow(
      "1 archive version(s) failed",
    );
    expect(store.objects.has(ledgerKey(version))).toBe(true);
    expect(store.objects.has(ledgerKey(yesterday))).toBe(false);
  });
});

describe("runOnce safeguards", () => {
  it("records nothing when the archive was republished during the download", async () => {
    const store = createMemoryStore();
    const lists = [
      [version],
      [{ ...version, updated: "2026-12-06T15:07:00+01:00" }],
    ];
    const republishing = {
      ...deps(store),
      fetchArchiveList: async () => lists.shift() ?? [],
    };

    await expect(runOnce(republishing)).rejects.toThrow("republished");
    expect(store.objects.has(ledgerKey(version))).toBe(false);
  });

  it("removes folders a crashed run left behind and keeps recent ones", async () => {
    const abandoned = join(workDir, "2026-12-05-old");
    const recent = join(workDir, "2026-12-06-busy");

    await mkdir(abandoned);
    await mkdir(recent);
    await utimes(
      abandoned,
      new Date("2026-12-06T01:00:00Z"),
      new Date("2026-12-06T01:00:00Z"),
    );
    await utimes(
      recent,
      new Date("2026-12-06T10:00:00Z"),
      new Date("2026-12-06T10:00:00Z"),
    );

    await runOnce(deps(createMemoryStore(), []));

    expect(await readdir(workDir)).toEqual(["2026-12-06-busy"]);
  });
});
