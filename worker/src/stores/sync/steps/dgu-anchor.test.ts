import { describe, expect, it, vi } from "vitest";

import type { ISyncTarget } from "../sync-target.js";
import type { ILocatorStore } from "../../store-location-types.js";

const { createDguAnchor } = await import("./dgu-anchor.js");

const target: ISyncTarget = {
  chain: "ntl",
  code: "20350",
  address: "Kralja Tomislava 12",
  city: "Našice",
  zipcode: null,
  skipGeoapify: false,
};

function record(extra: Partial<ILocatorStore>, lat = 45.49): ILocatorStore {
  return { address: "Kralja Tomislava 12", lat, lon: 18.09, ...extra };
}

const geocode = vi.fn(async () => null);

function anchorWith(
  records: ILocatorStore[],
  codes = ["20350"],
  store = target,
  geocoder: typeof geocode | null = null,
) {
  return createDguAnchor(
    new Map([["ntl", records]]),
    () => codes,
    geocoder,
    new AbortController().signal,
  )(store);
}

describe("createDguAnchor", () => {
  it("uses the chain's own point for the store's number", async () => {
    expect(await anchorWith([record({ codeSuffix: "0350" })])).toMatchObject({
      lat: 45.49,
      lon: 18.09,
    });
  });

  it("refuses a number another upstream code also ends in", async () => {
    expect(
      await anchorWith([record({ codeSuffix: "0350" })], ["20350", "30350"]),
    ).toBeNull();
  });

  it("lets a village point contest a number but never place it", async () => {
    expect(
      await anchorWith([record({ codeSuffix: "0350", approximate: true })]),
    ).toBeNull();
    expect(
      await anchorWith([
        record({ codeSuffix: "0350" }),
        record({ codeSuffix: "0350", approximate: true }, 45.6),
      ]),
    ).toBeNull();
  });

  it("asks Geoapify nothing without a key or after a recent miss", async () => {
    expect(await anchorWith([])).toBeNull();
    expect(
      await anchorWith(
        [],
        ["20350"],
        { ...target, skipGeoapify: true },
        geocode,
      ),
    ).toBeNull();
    expect(geocode).not.toHaveBeenCalled();
  });
});
