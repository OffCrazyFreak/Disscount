import { describe, expect, it } from "vitest";

import { chooseSize } from "./choose-size.js";

const product = (
  name: string,
  quantity: string | null,
  unit: string | null,
  unitPriceSize: number | null,
) => ({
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
        product("VREĆE ZA SMEĆE 50x65 20/1 ULTRA 40l", "20 kom", "KOMAD", 20),
      ),
    ).toEqual({
      size: { amount: 20, unit: "kom" },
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
