import { describe, expect, it } from "vitest";

import { describeOneProduct, type IListing } from "./twin-names.js";

function listings(...names: string[]): IListing[] {
  return names.map((name, i) => ({
    chain: i + 1,
    name,
    size: null,
    unit: null,
  }));
}

// The second side's chains differ from the first's, so only the names as a whole are compared.
function elsewhere(...names: string[]): IListing[] {
  return listings(...names).map((l) => ({ ...l, chain: l.chain + 100 }));
}

function sized(size: number, chain: number): IListing {
  return { chain, name: "SOK JABUKA", size, unit: "l" };
}

describe("describeOneProduct", () => {
  it("sees one product through chains' own abbreviations, units and case counts", () => {
    expect(
      describeOneProduct(
        listings(
          "BECUTAN MLIJEKO ZA DJECU 400ML PUMP",
          "Becutan mlijeko djecu 0,4 l",
        ),
        elsewhere(
          "BECUTAN 400ML MLIJEKO ZA DJECU #12",
          "BECUTAN MLIJEKO DJECU 400 ml (6)",
        ),
      ),
    ).toBe(true);
  });

  it.each([
    ["COCA COLA ZERO 1,5 L", "COCA COLA 1,5 L"],
    ["TIC TAC APPLE 54g", "TIC TAC ORANGE 54g"],
    ["OLIVAL KIDS MLIJEKO SPF50 200 ml", "OLIVAL KIDS MLIJEKO SPF30 200 ml"],
    ["SWIFFER MOKRE MARAMICE 20 KOM", "SWIFFER MOKRE MARAMICE 24 KOM"],
    ["SWIFFER MOKRE MARAMICE 20KOM", "SWIFFER MOKRE MARAMICE 24KOM"],
    ["ZORINA KREMA ZA RUKE 50 ml", "ZORINA KREMA ZA RUKE 75 ml"],
    ["PIVO SVIJETLO 6x0,5L", "PIVO SVIJETLO 0,5L"],
    ["PELENE GAĆICE M 14 KOM", "PELENE GAĆICE L 14 KOM"],
    ["PELENE GAĆICE 14 M", "PELENE GAĆICE 14 L"],
    ["PELENE MINI", "PELENE MAXI"],
    ["MAJICA S", "MAJICA XXL"],
    ["MAJICA XL", "MAJICA 2XL"],
    ["MAJICA VEL.S", "MAJICA VEL.L"],
    ["PELENE GAĆICE 14 S", "PELENE GAĆICE 14 L"],
  ])("tells %s from %s", (a, b) => {
    expect(describeOneProduct(listings(a, a), elsewhere(b, b))).toBe(false);
  });

  it("reads 12/1 as 12 pieces and ignores a number the other side never gives", () => {
    expect(
      describeOneProduct(
        listings("GILLETTE PATRONE 12KOM"),
        elsewhere("GILLETTE PATRONE 12/1"),
      ),
    ).toBe(true);
    expect(
      describeOneProduct(
        listings("GILLETTE PATRONE 12KOM"),
        elsewhere("GILLETTE PATRONE"),
      ),
    ).toBe(true);
  });

  it("lets one chain's odd name pass, but not a chain that names its two barcodes differently", () => {
    const old = listings(
      ...Array.from({ length: 11 }, () => "ORANCELLO AURA 0,7 L"),
    );

    expect(
      describeOneProduct(
        [
          ...old,
          {
            chain: 50,
            name: "ORANCELLO AURA 23% 0,7 L",
            size: null,
            unit: null,
          },
        ],
        elsewhere("ORANCELLO AURA 0,7 L", "ORANCELLO AURA 0,7 L"),
      ),
    ).toBe(true);
    expect(
      describeOneProduct(
        [
          ...old,
          { chain: 50, name: "LIMONCELLO AURA 23%", size: null, unit: null },
        ],
        [
          ...elsewhere("ORANCELLO AURA 0,7 L", "ORANCELLO AURA 0,7 L"),
          { chain: 50, name: "LIMONCELLO AURA 30%", size: null, unit: null },
        ],
      ),
    ).toBe(false);
  });

  it("refuses a word that exactly half of one side's chains use", () => {
    const old = Array.from({ length: 12 }, (_, i) =>
      i < 6 ? "GEL ALOE MENTA" : "GEL ALOE",
    );

    expect(
      describeOneProduct(listings(...old), elsewhere("GEL ALOE", "GEL ALOE")),
    ).toBe(false);
  });

  it("refuses sizes that differ when the names give none", () => {
    expect(describeOneProduct([sized(1, 1)], [sized(1.5, 2)])).toBe(false);
    expect(describeOneProduct([sized(1, 1)], [sized(1, 2)])).toBe(true);
  });

  it("refuses a tie between sizes whichever chain comes first", () => {
    const tied = [sized(1, 1), sized(1.5, 2)];

    expect(describeOneProduct(tied, [sized(1, 3)])).toBe(false);
    expect(describeOneProduct([...tied].reverse(), [sized(1, 3)])).toBe(false);
  });

  it("gives a chain with two codes one vote on the size", () => {
    expect(
      describeOneProduct(
        [sized(1, 1), sized(1, 1), sized(1.5, 2)],
        [sized(1, 3)],
      ),
    ).toBe(false);
  });
});
