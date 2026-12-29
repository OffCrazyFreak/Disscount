import { describe, expect, it } from "vitest";

import { findChangedParts, findUnknownChains } from "./find-changes.js";

const PRICES = ["prices.csv", "prices.csv: price", "prices.csv: available"];

describe("findChangedParts", () => {
  it("names a new or lost column once, with every chain that has it", () => {
    const seen = { konzum: PRICES, lidl: PRICES };
    const parts = ["prices.csv", "prices.csv: price", "prices.csv: stock"];

    expect(findChangedParts(seen, { konzum: parts, lidl: parts })).toEqual([
      {
        title: "cijene.dev added prices.csv: stock",
        sources: ["konzum", "lidl"],
      },
      {
        title: "cijene.dev removed prices.csv: available",
        sources: ["konzum", "lidl"],
      },
    ]);
  });

  it("names a lost file without each of its columns", () => {
    expect(findChangedParts({ konzum: PRICES }, { konzum: [] })).toEqual([
      { title: "cijene.dev removed prices.csv", sources: ["konzum"] },
    ]);
  });

  it("has nothing to say about an unchanged, missing or first seen chain", () => {
    expect(
      findChangedParts(
        { konzum: PRICES, lidl: PRICES },
        { konzum: PRICES, spar: ["other.csv"] },
      ),
    ).toEqual([]);
  });
});

describe("findUnknownChains", () => {
  it("names a chain the app has no name for, until it was seen", () => {
    const current = { konzum: PRICES, novi: PRICES };
    const names = { konzum: "Konzum" };

    expect(findUnknownChains({}, current, names)).toEqual([
      { title: "New chain without a name and logo: novi", sources: ["novi"] },
    ]);
    expect(findUnknownChains({ novi: PRICES }, current, names)).toEqual([]);
  });
});
