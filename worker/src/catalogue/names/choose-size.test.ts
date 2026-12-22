import { describe, expect, it } from "vitest";

import { chooseSize } from "./choose-size.js";

const product = (
  name: string,
  quantity: string | null,
  unit: string | null,
  unitPriceSize: number | null,
  chain = "alpha",
) => ({
  chain,
  name,
  quantity,
  unit,
  unitPriceSize,
});

describe("chooseSize", () => {
  it("takes the name's size when the unit price agrees", () => {
    expect(
      chooseSize(product("KEKS KRANCLE 400 g PEKAR", ",4", "kg", 0.4)),
    ).toEqual({
      size: { amount: 0.4, unit: "kg" },
      source: "name",
    });
  });

  it("takes the quantity when the unit price sides with it", () => {
    expect(
      chooseSize(
        product("DET. PERWOLL CAPS COLOR 21WL 0,28 kg", "21 kom", "KOM", 21),
      ),
    ).toEqual({
      size: { amount: 21, unit: "kom" },
      source: "quantity",
    });
  });

  it("prefers the unit column's unit when two sizes agree in amount", () => {
    expect(
      chooseSize(
        product("VREĆE ZA SMEĆE 50x65 ULTRA 20l", "20 kom", "KOMAD", 20),
      ).size,
    ).toEqual({
      amount: 20,
      unit: "kom",
    });
  });

  it("falls back to the unit price in the unit its column names", () => {
    expect(
      chooseSize(product("SIR EDAMER 40% BAYERNLAND", null, "KG", 0.25)),
    ).toEqual({
      size: { amount: 0.25, unit: "kg" },
      source: "unit_price",
    });
  });

  it("ignores Metro's unit price, which is for a case", () => {
    expect(
      chooseSize(
        product("3000G ARO ANANAS KOMADIĆI", "9000 G", "KG", 9, "metro"),
      ).size,
    ).toEqual({ amount: 3, unit: "kg" });
  });

  it("keeps the name's size without a unit price, and says when nothing is known", () => {
    expect(
      chooseSize(product("PIVO STELA 4 x 0,5L LIM.", null, "KOM", null)).source,
    ).toBe("name");
    expect(chooseSize(product("STOLICA MODENA", null, "KOM", null))).toEqual({
      size: null,
      source: "none",
    });
  });
});
