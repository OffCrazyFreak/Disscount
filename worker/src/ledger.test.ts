import { describe, expect, it } from "vitest";

import { ledgerKey, pendingVersions } from "./ledger.js";

const version = (date: string, updated: string) => ({
  date,
  updated,
  size: 1,
  url: `https://example.test/${date}.zip`,
});

describe("pendingVersions", () => {
  it("returns versions of the watched dates that the ledger lacks, oldest date first", () => {
    const seen = version("2026-12-05", "2026-12-05T15:07:10+01:00");
    const archives = [
      version("2026-12-06", "2026-12-06T09:07:00+01:00"),
      seen,
      version("2026-12-04", "2026-12-04T20:06:48+01:00"),
    ];

    const pending = pendingVersions(
      archives,
      ["2026-12-05", "2026-12-06"],
      new Set([ledgerKey(seen)]),
    );

    expect(pending.map((archive) => archive.date)).toEqual(["2026-12-06"]);
  });

  it("treats a republished archive of the same day as a new version", () => {
    const morning = version("2026-12-06", "2026-12-06T09:07:00+01:00");
    const afternoon = version("2026-12-06", "2026-12-06T15:07:00+01:00");

    const pending = pendingVersions(
      [afternoon],
      ["2026-12-06"],
      new Set([ledgerKey(morning)]),
    );

    expect(pending).toEqual([afternoon]);
  });
});

describe("ledgerKey", () => {
  it("groups by date and names the version by its UTC instant without colons", () => {
    expect(ledgerKey(version("2026-12-05", "2026-12-05T15:07:10+01:00"))).toBe(
      "ledger/v1/2026-12-05/2026-12-05T140710.000Z.json",
    );
  });
});
