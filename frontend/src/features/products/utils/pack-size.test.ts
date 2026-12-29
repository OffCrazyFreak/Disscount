import { describe, expect, it } from "vitest";

import { formatPackSize, packUnitLabel } from "./pack-size";

const english = (unit: string) => (unit === "kom" ? "pcs" : unit);

describe("formatPackSize", () => {
  it("writes the size in the reader's number format and language", () => {
    expect(formatPackSize("0.5", "l", "hr", (unit) => unit)).toBe("0,5 l");
    expect(formatPackSize("6", "kom", "en", english)).toBe("6 pcs");
    expect(formatPackSize("0.125", "kg", "de", (unit) => unit)).toBe(
      "0,125 kg",
    );
  });

  it("keeps the precision of a very small pack", () => {
    expect(formatPackSize("0.0001", "kg", "hr", (unit) => unit)).toBe(
      "0,0001 kg",
    );
  });

  it("keeps a chain's own unit it does not know", () => {
    expect(formatPackSize("1", "KOM", "hr", english)).toBe("1 KOM");
    expect(packUnitLabel("kom", english)).toBe("pcs");
  });
});
