import { expect, it } from "vitest";

import { checkAnswer } from "./check-answer.js";

const fixtures = [
  {
    title: "HIPP BABYSANFT VLA. MARA 2U1 ČIŠĆE.& 5X48 K.",
    retailerBrand: "HIPP",
    brand: "HiPP",
    name: "Vlažne maramice Babysanft 2u1",
    packs: 5,
    display: "Vlažne maramice Babysanft 2u1 za čišćenje",
    suffix: "5x48 k.",
    size: "240 kom",
  },
  {
    title: "FIRE MAX ŠIBICE 42 mm 10 x 40 KOMADA",
    retailerBrand: "FIRE",
    brand: "Fire Max",
    name: "Šibice 42 mm",
    packs: 10,
    suffix: "10 x 40 komada",
    size: "400 kom",
  },
  {
    title: "FIRE MAX ŠIBICE 55 mm 3 x 100 KOMADA",
    retailerBrand: "FIRE",
    brand: "Fire Max",
    name: "Šibice 55 mm",
    packs: 3,
    suffix: "3 x 100 komada",
    size: "300 kom",
  },
  {
    title: "WATER WIPES VLAŽNE MARAMICE 3 x 48 KOMADA",
    retailerBrand: "WATER",
    brand: "WaterWipes",
    name: "Vlažne maramice",
    packs: 3,
    display: "Water Wipes vlažne maramice",
    suffix: "3 x 48 komada",
    size: "144 kom",
  },
];

function sample(fixture: (typeof fixtures)[number]) {
  const { title, retailerBrand, brand, name, packs, size } = fixture;
  return {
    row: {
      chain: "mueller",
      name: title,
      brand: retailerBrand,
      unit: "kom",
      quantity: null as string | null,
    },
    answer: { brand, name, packs, size, sure: 3 },
  };
}

it.each(fixtures)("accepts the verified retail pack in $title", (fixture) => {
  const { row, answer } = sample(fixture);
  const expected = {
    held: null,
    name: (fixture.display ?? answer.name) + " " + fixture.suffix,
    brand: answer.brand,
  };

  expect(checkAnswer([row], answer, "")).toEqual(expected);
  expect(checkAnswer([row], answer, answer.size)).toEqual(expected);
  expect(checkAnswer([{ ...row, quantity: answer.size }], answer, "")).toEqual(
    expected,
  );
});

it.each([
  { chain: "dm" },
  { name: "OTHER WIPES VLAŽNE MARAMICE 3 x 48 KOMADA" },
  { name: "WATER WIPES VLAŽNE MARAMICE 3 x 48 K." },
  { name: "WATER WIPES VLAŽNE MARAMICE 3 x 48 KOMADA (12/1)" },
  { name: "WATER WIPES VLAŽNE MARAMICE 3 x 48 KOMADA 17" },
  { name: "WATER WIPES VLAŽNE MARAMICE KARTON 3 x 48 KOMADA" },
  { name: "WATER WIPES VLAŽNE MARAMICE 3 x 49 KOMADA" },
  { brand: "OTHER" },
  { unit: "kg" },
])("keeps an unverified retailer row held (%o)", (change) => {
  const { row, answer } = sample(fixtures[3]!);
  expect(checkAnswer([{ ...row, ...change }], answer, "").held).toBe(
    "lost number",
  );
});

it.each(["48", "12/1"])("holds conflicting quantity %s", (quantity) => {
  const { row, answer } = sample(fixtures[3]!);
  expect(checkAnswer([{ ...row, quantity }], answer, "").held).toBe(
    "pack count",
  );
});

it("keeps a single complete match pack and rejects conflicting or partial counts", () => {
  const { row, answer } = sample(fixtures[2]!);
  const name = "Šibice 55 mm 3 x 100 komada";
  expect(
    checkAnswer(
      [row],
      {
        ...answer,
        name: "Šibice 55 mm, 3 × 100 komada",
        brand: "Fire Max ",
        size: "300kom",
      },
      "",
    ),
  ).toMatchObject({ held: null, name });
  expect(checkAnswer([row], { ...answer, name }, "")).toMatchObject({
    held: null,
    name,
  });
  expect(
    checkAnswer([row], { ...answer, name: name + ", 100 komada" }, "").held,
  ).toBe("pack count");
  expect(
    checkAnswer([row], { ...answer, name, size: "100 kom" }, "").held,
  ).toBe("pack count");
});

it.each([
  { name: "Dječji šampon" },
  { packs: 2 },
  { size: "" },
  { size: "145 kom" },
  { size: "2 x 72 kom" },
])("holds an answer with different pack information (%o)", (change) => {
  const { row, answer } = sample(fixtures[3]!);
  expect(checkAnswer([row], { ...answer, ...change }, "").held).toBe(
    "pack count",
  );
});

it("holds an exact rule conflict even within the usual size tolerance", () => {
  const { row, answer } = sample(fixtures[3]!);
  expect(checkAnswer([row], answer, "145 kom").held).toBe("pack count");
});

it("keeps the lost-number check for competing retailer rows", () => {
  const { row, answer } = sample(fixtures[3]!);
  const other = { ...row, chain: "dm", name: row.name + " KARTON" };

  expect(checkAnswer([row, other], answer, "").held).toBe("lost number");
});

it("continues to require unrelated numbers, including a match's length", () => {
  const { row, answer } = sample(fixtures[2]!);
  expect(checkAnswer([row], { ...answer, name: "Šibice" }, "").held).toBe(
    "pack count",
  );
});

it.each([
  [{ name: "Vlažne maramice, 48 kom" }, "pack count"],
  [{ name: "Maramice 99" }, "pack count"],
  [{ brand: "Other" }, "pack count"],
  [{ sure: 1 }, "unsure"],
])("still checks other reasons to hold an answer (%o)", (change, why) => {
  const { row, answer } = sample(fixtures[3]!);
  expect(checkAnswer([row], { ...answer, ...change }, "").held).toBe(why);
});
