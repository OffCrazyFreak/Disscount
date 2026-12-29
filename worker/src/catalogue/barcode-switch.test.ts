import { describe, expect, it } from "vitest";

import { isSameProduct, type ISwitch } from "./barcode-switch.js";

function barcodeSwitch(change: Partial<ISwitch> = {}): ISwitch {
  return {
    chain: "dm",
    code: "10",
    member: "4066447242539",
    product: "4070765076691",
    switchedOn: "2026-12-15",
    name: "dmBio napitak od    badema 1l",
    unit: "KOM",
    quantity: "1 KOM",
    unitPriceSize: null,
    newName: "dmBio napitak od badema 1 l T",
    newUnit: "KOM",
    newQuantity: "1 KOM",
    newUnitPriceSize: null,
    otherSizes: [],
    ...change,
  };
}

describe("isSameProduct", () => {
  it("ignores spacing, case, diacritics and dm's trailing T", () => {
    expect(isSameProduct(barcodeSwitch())).toBe(true);
    expect(
      isSameProduct(
        barcodeSwitch({ name: "ČAJ ŠIPAK 40 g", newName: "Čaj sipak 40g" }),
      ),
    ).toBe(true);
  });

  it("refuses another size, variant or empty name", () => {
    expect(
      isSameProduct(
        barcodeSwitch({
          name: "MELLOW JAGODICE 280g",
          newName: "MELLOW JAGODICE 250g",
        }),
      ),
    ).toBe(false);
    expect(isSameProduct(barcodeSwitch({ name: " ", newName: "-" }))).toBe(
      false,
    );
  });

  it("refuses one name whose pack size changed", () => {
    const name = "MLIJEKO SVJEŽE";

    expect(
      isSameProduct(
        barcodeSwitch({
          name,
          newName: name,
          quantity: "1 L",
          newQuantity: "0.75 L",
        }),
      ),
    ).toBe(false);
  });

  it("refuses a new barcode any other chain gives another size", () => {
    expect(
      isSameProduct(
        barcodeSwitch({
          otherSizes: [
            { amount: 1, unit: "l" },
            { amount: 0.75, unit: "l" },
          ],
        }),
      ),
    ).toBe(false);
    expect(
      isSameProduct(barcodeSwitch({ otherSizes: [{ amount: 1, unit: "l" }] })),
    ).toBe(true);
  });

  it.each([
    ["an in-store key", "metro:277997"],
    ["a wrong check digit", "4070765076692"],
    ["a Vrutak bakery number", "4000000000006"],
    ["a 13-digit barcode cut to 12", "385033452437"],
  ])("refuses %s as the new barcode", (_, product) => {
    expect(isSameProduct(barcodeSwitch({ product }))).toBe(false);
  });

  it("takes a barcode whose leading zeros the product key dropped", () => {
    expect(isSameProduct(barcodeSwitch({ product: "28178041878" }))).toBe(true);
    expect(isSameProduct(barcodeSwitch({ product: "123456784" }))).toBe(true);
  });

  it("compares the old size with other chains when the new row has none", () => {
    const name = "MLIJEKO SVJEŽE";

    expect(
      isSameProduct(
        barcodeSwitch({
          name,
          newName: name,
          quantity: "1 L",
          newUnit: null,
          newQuantity: null,
          otherSizes: [{ amount: 0.75, unit: "l" }],
        }),
      ),
    ).toBe(false);
  });

  it.each([
    "KROFNA 12/1",
    "SHEBA MINI IZBOR RIBE 6*50G",
    "PIVO 6 PACK",
    "PIVO 6PACK",
  ])(
    "refuses %s behind an in-store code, whose barcode may be one piece",
    (name) => {
      const names = { name, newName: name };

      expect(isSameProduct(barcodeSwitch(names))).toBe(true);
      expect(
        isSameProduct(barcodeSwitch({ ...names, member: "eurospin:10" })),
      ).toBe(false);
    },
  );
});

it("keeps conflicting sets separate even when neither has a publishable size", () => {
  const name = "Šampon 200 ml i gel 100 ml";
  expect(
    isSameProduct(
      barcodeSwitch({
        name,
        newName: name,
        unit: "l",
        newUnit: "l",
        quantity: "100 ml",
        newQuantity: "300 ml",
        unitPriceSize: 0.1,
        newUnitPriceSize: 0.3,
      }),
    ),
  ).toBe(false);
});
