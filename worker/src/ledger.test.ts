import { describe, expect, it } from "vitest";

import { historyGaps, pendingVersions, versionId } from "./ledger.js";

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
      new Set([versionId(seen)]),
    );

    expect(pending.map((archive) => archive.date)).toEqual(["2026-12-06"]);
  });

  it("treats a republished archive of the same day as a new version", () => {
    const morning = version("2026-12-06", "2026-12-06T09:07:00+01:00");
    const afternoon = version("2026-12-06", "2026-12-06T15:07:00+01:00");

    expect(
      pendingVersions(
        [afternoon],
        ["2026-12-06"],
        new Set([versionId(morning)]),
      ),
    ).toEqual([afternoon]);
  });

  it("skips a day older than one already imported", () => {
    const today = version("2026-12-06", "2026-12-06T09:07:00+01:00");
    const yesterday = version("2026-12-05", "2026-12-05T20:07:00+01:00");

    expect(
      pendingVersions(
        [yesterday, today],
        ["2026-12-05", "2026-12-06"],
        new Set([versionId(today)]),
      ),
    ).toEqual([]);
  });
});

describe("versionId", () => {
  it("names a version by its date and UTC instant, whatever offset upstream writes", () => {
    expect(versionId(version("2026-12-05", "2026-12-05T15:07:10+01:00"))).toBe(
      versionId(version("2026-12-05", "2026-12-05T14:07:10Z")),
    );
  });
});

describe("historyGaps", () => {
  const listed = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"].map(
    (date) => version(date, `${date}T11:07:00+01:00`),
  );

  it("names the days published between the first and newest imported day that never imported", () => {
    expect(historyGaps(listed, ["2026-12-01", "2026-12-04"])).toEqual([
      "2026-12-02",
      "2026-12-03",
    ]);
  });

  it("counts no day before the first import or after the newest as missing", () => {
    expect(historyGaps(listed, ["2026-12-02", "2026-12-03"])).toEqual([]);
    expect(historyGaps(listed, [])).toEqual([]);
  });
});
