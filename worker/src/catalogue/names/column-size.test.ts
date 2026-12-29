import { describe, expect, it } from "vitest";

import { sizeFromColumns } from "./column-size.js";

describe("sizeFromColumns", () => {
  it.each([
    ["konzum", "ko", "0.25 kg", { amount: 0.25, unit: "kg" }],
    // Metro lists a case of 24 cans of 0,5 l, and Jadranka 10 packs of 100 g to a kilogram.
    ["metro", "L", "12 L", null],
    ["jadranka_trgovina", "KG", "10", null],
    ["lidl", "500g", "0.523", { amount: 0.5, unit: "kg" }],
    ["lidl", "6x100ml", "0.65", { amount: 0.6, unit: "l" }],
    ["lidl", "15 m", "1", { amount: 15, unit: "m" }],
    ["lidl", "g (1kg)", "0.412", null],
    ["lidl", "bez (1 kom.)", "1.72", null],
  ])("%s: %s %s", (chain, unit, quantity, size) => {
    expect(sizeFromColumns({ chain, unit, quantity })).toEqual(size);
  });
});
