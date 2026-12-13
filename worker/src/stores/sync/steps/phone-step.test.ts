import { describe, expect, it } from "vitest";

import type { IStoreRow } from "../../pin-repository.js";
import type { ILocatorStore } from "../../store-location-types.js";
import { fillPhones } from "./phone-step.js";

function store(code: string, address: string, phone: string | null): IStoreRow {
  return {
    chain: "trgovina-krk",
    code,
    address,
    city: "Krk",
    zipcode: null,
    lat: null,
    lon: null,
    phone,
    pinSource: null,
    pinAddress: null,
    lastAttemptAt: null,
    geoapifyMissedAt: null,
  };
}

const RECORDS: ILocatorStore[] = [
  {
    address: "Vršanska 18",
    city: "Krk",
    lat: 45.03,
    lon: 14.57,
    phone: "+38551221011",
  },
  {
    address: "Lukobran 4",
    city: "Krk",
    lat: 45.02,
    lon: 14.57,
    phone: "+38551221099",
  },
];

describe("fillPhones", () => {
  it("gives a store without a phone its finder's number and leaves the others", async () => {
    const saved: string[] = [];
    const filled = await fillPhones(
      [
        store("101", "Vršanska 18", null),
        store("102", "Lukobran 4", "+38551000000"),
      ],
      new Map([["trgovina-krk", RECORDS]]),
      async (store, phone) => {
        saved.push(`${store.code} ${phone}`);
        return true;
      },
      AbortSignal.timeout(5_000),
    );

    expect(filled).toBe(1);
    expect(saved).toEqual(["101 +38551221011"]);
  });
});
