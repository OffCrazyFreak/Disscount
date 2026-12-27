import { describe, expect, it } from "vitest";

import { toTisakStore } from "./tisak-locator.js";

// As served by the finder on 2026-12-28.
const ROW = {
  code: "918390",
  address: "TRG HRVATSKOG PROLJEĆA 12<br/>35000 SLAVONSKI BROD",
  lat: 45.1629715,
  lng: 18.0104122,
};

describe("toTisakStore", () => {
  it("reads the store code, point, street and town", () => {
    expect(toTisakStore(ROW)).toEqual({
      code: "918390",
      address: "TRG HRVATSKOG PROLJEĆA 12",
      city: "SLAVONSKI BROD",
      zipcode: "35000",
      lat: 45.1629715,
      lon: 18.0104122,
    });
  });

  it("skips a row without a point inside Croatia", () => {
    expect(toTisakStore({ ...ROW, lat: null })).toBeNull();
    expect(toTisakStore({ ...ROW, lat: 48.2 })).toBeNull();
  });
});
