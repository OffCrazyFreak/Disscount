import { describe, expect, it } from "vitest";

import { readIpLocation } from "@/features/map/utils/view/ip-location";

function place(description: string) {
  return [
    { name: "sentry-trace", description: "abc" },
    { name: "place", description },
  ];
}

describe("readIpLocation", () => {
  it("reads a Croatian guess, rounded to about a kilometre", () => {
    expect(readIpLocation(place("46.38452 16.43391"))).toEqual({
      lat: 46.38,
      lon: 16.43,
    });
  });

  it("ignores a guess outside Croatia", () => {
    expect(readIpLocation(place("48.2 16.37"))).toBeNull();
  });

  it("ignores a missing or broken place", () => {
    expect(readIpLocation([])).toBeNull();

    for (const broken of ["", " ", "abc 16", "45.8", "45.8 16.4 1"]) {
      expect(readIpLocation(place(broken))).toBeNull();
    }
  });
});
