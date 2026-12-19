import { describe, expect, it } from "vitest";

import { previousDate, toZagrebDate } from "./zagreb-date.js";

describe("toZagrebDate", () => {
  it("uses the Zagreb day around UTC midnight", () => {
    expect(toZagrebDate(new Date("2026-12-05T23:30:00Z"))).toBe("2026-12-06");
    expect(toZagrebDate(new Date("2026-07-05T21:59:00Z"))).toBe("2026-07-05");
    expect(toZagrebDate(new Date("2026-07-05T22:00:00Z"))).toBe("2026-07-06");
  });
});

describe("previousDate", () => {
  it("crosses month, year and DST boundaries", () => {
    expect(previousDate("2026-12-01")).toBe("2026-11-30");
    expect(previousDate("2027-01-01")).toBe("2026-12-31");
    expect(previousDate("2026-03-30")).toBe("2026-03-29");
  });
});
