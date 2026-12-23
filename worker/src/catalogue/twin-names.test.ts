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
    ["ZORINA KREMA ZA RUKE 50 ml", "ZORINA KREMA ZA RUKE 75 ml"],
  ])("tells %s from %s", (a, b) => {
    expect(describeOneProduct(listings(a, a), elsewhere(b, b))).toBe(false);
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

  it("refuses sizes that differ when the names give none", () => {
    const sized = (size: number, chain: number) => ({
      chain,
      name: "SOK JABUKA",
      size,
      unit: "l",
    });

    expect(describeOneProduct([sized(1, 1)], [sized(1.5, 2)])).toBe(false);
    expect(describeOneProduct([sized(1, 1)], [sized(1, 2)])).toBe(true);
  });
});
