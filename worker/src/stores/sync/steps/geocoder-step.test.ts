import { describe, expect, it, vi } from "vitest";

import type { ISyncTarget } from "../sync-target.js";

import { resolveWithGeocoder } from "./geocoder-step.js";

const saveResolvedLocation = vi.fn();

const PIN = {
  lat: 45.7156,
  lon: 16.0592,
  source: "geoapify",
  precision: "building",
} as const;

describe("resolveWithGeocoder", () => {
  it("searches with the chain's address but saves upstream's", async () => {
    const geocode = vi.fn().mockResolvedValue(PIN);
    const target: ISyncTarget = {
      chain: "stridon",
      code: "Prod.10",
      address: "Lj.Posavskog 23",
      city: "V.gorica",
      zipcode: null,
      skipGeoapify: false,
      lookup: {
        address: "Ulica Ljudevita Posavskog 23",
        city: "Velika Gorica",
      },
    };

    await resolveWithGeocoder(
      [target],
      { save: saveResolvedLocation, geocode, limit: 1, intervalMs: 0 },
      new AbortController().signal,
    );

    expect(geocode).toHaveBeenCalledWith(
      "Ulica Ljudevita Posavskog 23",
      "Velika Gorica",
      expect.any(AbortSignal),
    );
    expect(saveResolvedLocation).toHaveBeenCalledWith(target, PIN);
  });
});
