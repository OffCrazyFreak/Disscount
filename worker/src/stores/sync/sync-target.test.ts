import { describe, expect, it } from "vitest";

import type { IStoreRow } from "../pin-repository.js";
import { findSyncTargets } from "./sync-target.js";

function row(extra: Partial<IStoreRow> = {}): IStoreRow {
  return {
    chain: "stridon",
    code: "Prod.47",
    address: "Trg L.I.Oriovčanina",
    city: "Novska",
    zipcode: null,
    lat: null,
    lon: null,
    phone: null,
    pinSource: null,
    pinAddress: null,
    lastAttemptAt: null,
    geoapifyMissedAt: null,
    ...extra,
  };
}

const NOW = Date.parse("2026-12-13T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const none = new Map<string, { lat: number; lon: number }>();

function targets(
  stores: IStoreRow[],
  overrides = none,
  holds = new Set<string>(),
) {
  return findSyncTargets(stores, NOW, overrides, holds);
}

describe("findSyncTargets", () => {
  it("looks up a store with no pin", () => {
    expect(targets([row()])).toEqual([
      expect.objectContaining({
        chain: "stridon",
        code: "Prod.47",
        skipGeoapify: false,
      }),
    ]);
  });

  it("waits a week after every source missed", () => {
    expect(targets([row({ lastAttemptAt: new Date(NOW - 2 * DAY) })])).toEqual(
      [],
    );
    expect(
      targets([row({ lastAttemptAt: new Date(NOW - 8 * DAY) })]),
    ).toHaveLength(1);
  });

  it("skips Geoapify for a week after it missed", () => {
    expect(
      targets([row({ geoapifyMissedAt: new Date(NOW - DAY) })])[0]
        ?.skipGeoapify,
    ).toBe(true);
  });

  it("leaves a pin for the current address alone and looks up a stale one", () => {
    const pinned = {
      lat: 45.3,
      lon: 16.9,
      pinSource: "dgu" as const,
      pinAddress: "Trg L.I.Oriovčanina",
    };

    expect(targets([row(pinned)])).toEqual([]);
    expect(targets([row({ ...pinned, address: "Vukovarska 5" })])).toHaveLength(
      1,
    );
  });

  it("never looks up a hand-placed, held or overridden store", () => {
    expect(
      targets([row({ lat: 45.3, lon: 16.9, pinSource: "manual" })]),
    ).toEqual([]);
    expect(targets([row()], none, new Set(["stridon:Prod.47"]))).toEqual([]);
    expect(
      targets(
        [row()],
        new Map([["stridon:Prod.47", { lat: 45.3, lon: 16.9 }]]),
      ),
    ).toEqual([]);
  });

  // An override that fails the checks must not hide the store from the sync.
  it("still looks up a store whose override points outside Croatia", () => {
    expect(
      targets(
        [row()],
        new Map([["stridon:Prod.47", { lat: 48.2, lon: 16.37 }]]),
      ),
    ).toHaveLength(1);
  });
});
