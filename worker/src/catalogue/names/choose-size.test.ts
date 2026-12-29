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

describe("pack evidence from retailer listings", () => {
  it("keeps the printed weight and volume for confirmed retailer errors", () => {
    expect(
      chooseSize(
        product(
          "CAJ BRUSNICA 40 G TEA ADORO",
          "0,400 KG",
          "KOM",
          0.4,
          "plodine",
        ),
      ).size,
    ).toEqual({ amount: 0.04, unit: "kg" });
    expect(
      chooseSize(product("VINO VRANAC 2 l", "2,0", "KOM", 2, "pivac")).size,
    ).toEqual({ amount: 2, unit: "l" });
    const soup = product(
      "JUHA GOVEĐA S TJ. 65 g XXL",
      "0,065",
      "kom",
      null,
      "tommy",
    );
    expect(chooseSize({ ...soup, barcode: "3856020236410" }).size).toEqual({
      amount: 0.195,
      unit: "kg",
    });
    expect(chooseSize(soup).size).toEqual({ amount: 0.065, unit: "kg" });
  });

  it("uses the can volume confirmed by the second listing", () => {
    expect(
      chooseSize(
        product("COCA COLA ZERO 0,33ml LIM", null, null, null, "zabac"),
      ).size,
    ).toEqual({ amount: 0.33, unit: "l" });
  });

  it.each([
    ["KRUH BESKV. 0,40 g S A SJEMENKAMA", null, "kom", 0.399814, 0.4, "kg"],
    ["FELIX 4x85 g", "0.085 kg", "KOM", 0.085, 0.34, "kg"],
    ["ŠEĆER U PRAHU 25/1", "25", "kom", 25, 25, "kom"],
    ["FELIX SEN.4x100 g ME SO", "0.1 kg", "KOM", 0.1, 0.4, "kg"],
    ["JUHA 65gX3 3PACK", "5,13", "KOM", 0.19505, 0.195, "kg"],
    ["VINO VRANAC 5/1 L (2)", "5 L", "kom", 5, 5, "l"],
    ["ŠEĆER BIJ.KRISTAL 25/1", "1", "kg", null, 25, "kg"],
    ["JAJA 10/1", "10", "kom", 10, 10, "kom"],
    ["VLAŽNE MARAMICE 3x56 KOMADA", "56", "kom", 56, 168, "kom"],
    ["KAJAL 0,7 g", null, null, null, 0.0007, "kg"],
  ] as const)("reads %s", (name, quantity, unit, implied, amount, expected) => {
    expect(chooseSize(product(name, quantity, unit, implied)).size).toEqual({
      amount,
      unit: expected,
    });
  });

  it.each([
    ["U-BAGET BIJELI 0,270G,KLARA", "0.270 GR", "KG", 0.00027],
    ["KUKURUZNI JASTUČIĆ SA SIROM 0,86G,KLARA", "0.860 GR", "KG", 0.00086],
    ["ŠUNKA ZA PIZZU", "5300", "kg", 5300],
    ["U-BAGET BIJELI", "0.270 GR", "KG", 0.00027],
    ["ŠUNKA ZA PIZZU 5300KG PIK", null, "kg", null],
    ["AGROTEKSTIL 18 g 1,6x10 m", ",018", "kg", 0.018],
  ] as const)(
    "does not price %s by an unreliable weight",
    (name, quantity, unit, implied) => {
      expect(
        chooseSize(product(name, quantity, unit, implied)).size,
      ).toBeNull();
    },
  );
});

it.each([
  "DOKOLJENKA AMY 2 P",
  "Stopalice 2P",
  "Rukavice 2 parova",
  "Carape 2-para",
  "Carape 2.par",
])("withholds a piece price for %s", (name) => {
  expect(chooseSize(product(name, "2", "kom", 2, "spar")).size).toBeNull();
});

it("keeps a piece count when P follows a slash in a clothing range", () => {
  expect(
    chooseSize(product("Čarape 35/38/P 5 kom", "5", "kom", 5, "spar")).size,
  ).toEqual({ amount: 5, unit: "kom" });
});

it("does not price five pairs as five individual pieces", () => {
  expect(
    chooseSize(product("ŽEN.ČARAPE SORT 5 pari", "5,0000", "kom", 5, "spar"))
      .size,
  ).toBeNull();
  expect(
    chooseSize(product("ŽEN.ČARAPE SORT 5 kom", "5,0000", "kom", 5, "spar"))
      .size,
  ).toEqual({ amount: 5, unit: "kom" });
});

it.each(["EDT30ML+GEL100ML", "Šampon 200 ml i gel 100 ml", "2x125g + 2x100g"])(
  "does not price a whole set by one component: %s",
  (name) => {
    expect(chooseSize(product(name, "100 ml", "l", 0.1)).size).toBeNull();
  },
);

it.each([
  "Luminarc čaša 300 ml",
  "Hunter posuda za pse XL 1900 ml, nehrđajući čelik",
  "KEEEPER LEO KUTIJA S KOTACIMA 37 L PROZIRNA",
  "LAMPICE CLUSTER 500L/4M LED",
  "16/1 FINE LIFE T PAP,4SL,150L",
  "VREĆICA SDX16-492G NG 16X8X21",
  "SVJETILJKA LED 24W STROPNA 3/1 OKRUGLA BIJELA BH-16-22280",
])("does not price a product specification as a pack: %s", (name) => {
  expect(chooseSize(product(name, null, "KOM", null)).size).toBeNull();
});

it("does not substitute a paper case weight for the sheet count", () => {
  expect(
    chooseSize(product("16/1 FINE LIFE T PAP,4SL,150L", "5928 G", "KG", null))
      .size,
  ).toBeNull();
});

it.each(["Kutija mlijeka 1 L", "Mlijeko 1 L kutija", "Mlijeko kutija 1 L"])(
  "keeps the drink volume for %s",
  (name) => {
    expect(chooseSize(product(name, null, "KOM", null)).size).toEqual({
      amount: 1,
      unit: "l",
    });
  },
);

it("does not restore glass capacity from a quantity column", () => {
  expect(
    chooseSize(product("Čaša 300 ml", "300 ml", "ml", 0.3)).size,
  ).toBeNull();
});

it.each([
  "Sredstvo za pranje čaša 1 L",
  "Deterdžent za pranje posuda 1 L",
  "Sredstvo za čišćenje čaša i šalica 1 L",
  "Tekućina za čaše 1 L",
])("keeps the volume of the cleaner in %s", (name) => {
  expect(chooseSize(product(name, "1 l", "l", 1)).size).toEqual({
    amount: 1,
    unit: "l",
  });
  expect(chooseSize(product(name, null, "KOM", null)).size).toEqual({
    amount: 1,
    unit: "l",
  });
});

it.each([
  ["VREĆICA TEKUĆEG SAPUNA 500 ML", "500 ml", "ML", 0.5],
  ["BOCA MLIJEKA 1 L", "1", "L", 1],
  ["BOCA TEKUĆEG JOGURTA 1 L", "1", "L", 1],
  ["BOCA VODE 1 L", "1", "L", 1],
  ["PROTEIN SHAKE 0.5L", null, null, 0.5],
  ["SHAKERATO 250ml", null, null, 0.25],
  ["GEL ZA TUŠIRANJE 160 ML / SHOWER GEL 160 ML", null, null, 0.16],
  ["GEL ZA TUŠIRANJE + ŠAMPON 2 U 1 250 ML", null, null, 0.25],
  ["ŠAMPON + BALZAM 2-U-1 250 ML", null, null, 0.25],
  ["GEL ZA TUŠ. + ŠAMPON 250 ml SIRENA", null, null, 0.25],
  ["VODKA 0,7L + SHAKER", null, null, 0.7],
  ["KANISTER 5L ANTIFRIZ", null, null, 5],
  ["KANISTER 5 L TEKUĆINA ZA STAKLA", null, null, 5],
  ["GEL ZA TUŠ. + ŠAMPON 250 ML / SHOWER GEL 250 ML", null, null, 0.25],
  ["WC GEL 500 ML + KREMA ZA ČIŠĆENJE 500 ML", "1", "L", 1],
  ["ŠAMPON + BALZAM 2-IN-1 250 ML", null, null, 0.25],
  ["GEL 160 ml (0,16 L)", null, null, 0.16],
  ["ŠAMPON ZA KOSU I TIJELO 160 ml", null, null, 0.16],
  ["NIVEA SUN RASPRŠIVAČ 200ml", null, null, 0.2],
  ["ŠTIRKA METEOR 500ML PRSKALICA", null, null, 0.5],
  ["TEKUĆI SAPUN U DOZATORU 300 ml", null, null, 0.3],
  ["KANISTER ADBLUE 5 L", null, null, 5],
  ["ŠAMPON + BALZAM 2\u2011IN\u20111 250 ML", null, null, 0.25],
  ["KREMA-GEL ZA TUŠIRANJE 200 ML / SHOWER GEL 200 ML", null, null, 0.2],
  ["ADBLUE KANISTER 5 L", null, null, 5],
  ["LEDENI ČAJ KUTIJA 1 L", "1", "L", 1],
])("keeps the contents of %s", (name, quantity, unit, amount) => {
  expect(chooseSize(product(name, quantity, unit, amount)).size).toEqual({
    amount,
    unit: "l",
  });
});

it.each(["BOCA ZA MLIJEKO 1 L", "BOCA ZA ČUVANJE MLIJEKA 1 L"])(
  "ignores the capacity of %s even with matching columns",
  (name) => {
    expect(chooseSize(product(name, "1", "L", 1)).size).toBeNull();
  },
);

it.each([
  "POLLEO SHAKER GO HARD OR GO HOME 0.6L",
  "Šejker 600 ml",
  "POLLEO SHAKERI 600 ML",
  "SHAKERS 2 X 600 ML",
])("keeps the capacity of %s out of litre prices", (name) => {
  expect(chooseSize(product(name, "0.60 l", "ko", null)).size).toBeNull();
  expect(chooseSize(product(name, "600 ml", "l", 0.6)).size).toBeNull();
});

it.each([
  "ANGEL GEL ZA TUŠ.160 ml LOS.ZA TIJELO 160 ml *BD",
  "Šampon 160 ml i gel 160 ml",
  "Gel 160 ml losion 160 ml",
  "SET GEL ZA TUŠIRANJE 160 ML + LOSION ZA TIJELO",
  "SET GEL ZA TUŠIRANJE 160 ML I LOSION ZA TIJELO",
  "SET GEL ZA TUŠIRANJE 2 X 160 ML + LOSION ZA TIJELO",
])("does not price a toiletry set by one component in %s", (name) => {
  expect(chooseSize(product(name, null, "kom", null)).size).toBeNull();
  expect(chooseSize(product(name, "160 ml", "l", 0.16)).size).toBeNull();
});

it.each([
  "CAJNIK MORSKI MOTIV 1L",
  "TERMOFOR 0,8 L ALABASTER",
  "FERM DOZATOR ZA SAMOZALIJEVANJE 500 ML",
  "DRŽAČ TEKUĆEG SAPUNA 500 ml",
  "FERM TLACNA PRSKALICA 1L",
  "RASPRŠIVAČ S PUMPICOM PLASTIČNI 100 ml",
  "SHELL KANISTER 5 l",
])("ignores the vessel volume in %s", (name) => {
  expect(chooseSize(product(name, null, null, null)).size).toBeNull();
  expect(chooseSize(product(name, "1", "l", 1)).size).toBeNull();
});

it.each(["DZEPNA VAGA 5 kg", "MEHANICKA VAGA 5 kg", "PRSKALICA 1L + NASTAVAK"])(
  "gives no unit price for %s",
  (name) => {
    expect(chooseSize(product(name, null, "KOM", null)).size).toBeNull();
  },
);

it("keeps the piece count of a shaker multipack", () => {
  expect(chooseSize(product("SHAKERS 2 X 600 ML", "2", "KOM", 2)).size).toEqual(
    { amount: 2, unit: "kom" },
  );
});

it("keeps the weight of cooked ham marked vaga", () => {
  expect(chooseSize(product("KUH.ŠUNKA VAGA 1KG", null, null, 1)).size).toEqual(
    { amount: 1, unit: "kg" },
  );
});

it.each([
  ["SHAKER 3/1 50 cl INOX", null],
  ["ADK Aku. tlačna prskalica 16L-MT301", "5"],
])("gives no per-piece price for %s", (name, quantity) => {
  expect(chooseSize(product(name, quantity, "KOM", null)).size).toBeNull();
});

it("adds two cleaning gels together", () => {
  expect(
    chooseSize(product("MR.MUSCLE VODO GEL 1L+ KUH.GEL 1L*", "2.00", "L", 2))
      .size,
  ).toEqual({ amount: 2, unit: "l" });
});

it("keeps the weight of loose produce marked vaga", () => {
  expect(chooseSize(product("JABUKA GALA VAGA", "1", "kg", 1)).size).toEqual({
    amount: 1,
    unit: "kg",
  });
});

it("keeps a scale's piece count but ignores its maximum load", () => {
  expect(
    chooseSize(product("VAGA KUHINJSKA 15 kg", "15", "kg", 15)).size,
  ).toBeNull();
  expect(
    chooseSize(product("VAGA KUHINJSKA KS-505R", "1", "kom", 1)).size,
  ).toEqual({ amount: 1, unit: "kom" });
});

it("retains a confirmed container count without pricing the capacity", () => {
  expect(
    chooseSize(product("POSUDE ZA HRANU 3/1 500 ML", "3", "KOM", 3)).size,
  ).toEqual({ amount: 3, unit: "kom" });
});

it.each([
  "Brand vrč 1,5 l",
  "Brand bokal 1,5 l",
  "Brand kutija za hranu 1,5 l",
])("ignores capacity after a brand in %s", (name) => {
  expect(chooseSize(product(name, "1,5 l", "L", 1.5)).size).toBeNull();
});

describe("packaging sold empty", () => {
  it.each([
    ["plodine", "DEPOZIT GAJBA PIVO 0,5 L VELEBITSKO"],
    ["plodine", "DEP.GAJBA 0,5 L"],
    ["plodine", "DEPOZIT PVC JAMNICA 0,33 L"],
    ["plodine", "DEPOZIT BOCA 0,5 L"],
    ["boso", "AMBAL GAJBA 500 ml PIVO BECKS"],
    ["ktc", "GAJBA STUDENAC 0.25L POV."],
    ["vrutak", "NOSILJKA 1,00L STUDENAC"],
    ["vrutak", "NOSILJKA 0,50L STIEGL"],
  ])("ignores capacity on %s listing %s", (chain, name) => {
    expect(chooseSize(product(name, null, "KOM", null, chain))).toEqual({
      size: null,
      source: "none",
    });
  });

  it("ignores the verified empty soap dispenser but keeps a refill", () => {
    const dispenser = {
      ...product("SEIFENSPENDER 250ML FLOW BLAU", null, "kom", null, "mueller"),
      barcode: "4002942653036",
    };
    expect(chooseSize(dispenser).size).toBeNull();
    expect(
      chooseSize({ ...dispenser, name: "SEIFENSPENDER REFILL 250ML" }).size,
    ).toEqual({ amount: 0.25, unit: "l" });
  });

  it("keeps a confirmed drink with a carrier tag", () => {
    expect(
      chooseSize(
        product(
          "PIVO 0,5L KARLOVAČKO RADLER CRNI LIMUN /NOSILJKA/",
          "2",
          "KOM",
          0.5,
          "jadranka_trgovina",
        ),
      ).size,
    ).toEqual({ amount: 0.5, unit: "l" });
  });
});
