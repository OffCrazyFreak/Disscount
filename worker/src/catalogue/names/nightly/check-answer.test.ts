import { describe, expect, it } from "vitest";

import { checkAnswer } from "./check-answer.js";

const store = (name: string, unit = "kom") => [
  { chain: "konzum", name, brand: "DUKAT", unit, quantity: "0,15" },
];
const answer = (over: object = {}) => ({
  brand: "Dukat",
  name: "Voćni jogurt jagoda",
  size: "0.15 kg",
  packs: 1,
  sure: 3,
  ...over,
});
const held = (name: string, over: object, ruleSize = "0.15 kg") =>
  checkAnswer(store(name), answer(over), ruleSize).held;

describe("checkAnswer", () => {
  it.each([
    [
      "HULAHOPKE LIZA 20 DEN V.1/2 CRNE 2P",
      "Hulahopke Liza 20 DEN V.1/2 crne",
      "2 kom",
    ],
    [
      "NAZUVICE HIGH CUT 2P NOS 43-46 BLACK",
      "Nazuvice High Cut NOS 43-46 Black",
      "2 kom",
    ],
    ["SOCKE QUARTER 3P NOS 35/38", "Socke Quarter NOS 35/38", "3 kom"],
    ["Čarape 2 para", "Čarape 2 para", "2 komad"],
    ["Čarape 2 para", "Čarape 2 para", "2/1"],
    ["Hulahopke V.2/1 2P", "Hulahopke 2P", ""],
    ["Hulahopke V.2/1 2P", "Hulahopke V.1/2 2P", ""],
    ["Liza 2 DEN", "Hulahopke Liza 2P DEN", ""],
    ["Čarape 2 PARA", "Čarape", "2 kom"],
    ["Čarape 7 pari", "Čarape 7 pari", "7 kom"],
    ["Rukavice 5 parova", "Rukavice 5 kom", ""],
    ["DOKOLJENKE 2P", "Dokoljenke", "2 kom"],
    ["QUARTER CUSHIONED 2P NOS 35/38", "Čarape 35/38", "2 kom"],
    ["ČARAPE 3PARA", "Čarape 3 para", "3 kom"],
    ["ČARAPE 2 PARA", "Čarape 2 para, 2 komad", ""],
    ["ČARAPE 2 PARA", "Čarape 2 para, 2/1", ""],
    ["ČARAPE 2 PARA", "Čarape 2 para, 3 para", ""],
    ["ČARAPE 2 PARA", "Čarape 2 para, 2 kom", ""],
  ])("holds a changed pair count in %s", (raw, name, size) => {
    expect(held(raw, { name, size }, "")).toBe("pair count");
  });

  it.each([
    ["Hulahopke Liza V. 2/1 crne 2P", "Hulahopke Liza V. 2/1 crne 2P", ""],
    ["Bodi V.62/68", "Bodi 62/68", ""],
    ["HULAHOPKE LIZA V.2/1 CRNE 2P", "Hulahopke Liza V.2/1 crne 2P", ""],
    ["ČARAPE 2PARA", "Čarape 2 para", ""],
    ["Ulošci 1 par", "Ulošci 1 par", ""],
    ["Čarape 3P", "Čarape 3P", ""],
    ["Elfa 2P", "Elfa", "2 kom"],
    ["Olovke 5 kom", "Olovke", "5 kom"],
  ])("retains supported wording in %s", (raw, name, size) => {
    expect(held(raw, { name, size }, "")).toBeNull();
  });

  it("passes a supported name and takes the pack size out of it", () => {
    expect(
      checkAnswer(
        store("JOG.VOC.JAGODA 150 G DUKAT"),
        answer({ name: "Voćni jogurt jagoda, 150 g" }),
        "0.15 kg",
      ),
    ).toEqual({ held: null, name: "Voćni jogurt jagoda", brand: "Dukat" });
  });

  it.each([
    ["JOG 150 G DUKAT", { sure: 1 }, "unsure"],
    ["JOG 150 G DUKAT", { name: "Jogurt 3,2 %" }, "invented number"],
    ["JOG 3,2% 150 G DUKAT", {}, "lost number"],
    ["JOG 150 G DUKAT", { brand: "Vindija" }, "brand not in text"],
    ["JOG 150 G DUKAT", { size: "0.5 kg" }, "size differs"],
    ["JOG 150 G DUKAT", { size: "w" }, "weighed without kg"],
    ["JOG 150 G DUKAT", { name: "Jogurt bez glutena" }, "dietary claim"],
  ])("holds %s answered with %o", (name, over, why) => {
    expect(held(name, over)).toBe(why);
  });

  it("accepts a dietary claim a store wrote in a list", () => {
    expect(
      held("JOG BEZ LAKTOZE I GLUTENA 150 G", { name: "Jogurt bez glutena" }),
    ).toBeNull();
  });

  it.each([
    ["JUHA BEZ GLUTAMATA 150 G", "Juha bez glutena"],
    ["LACTOSE FREE JOG 150 G", "Jogurt Gluten & lactose free"],
    ["KEKSI BEZ GLUTENA 150 G", "Keksi bez glutena/laktoze"],
  ])("does not read a gluten claim into %s", (name, cleaned) => {
    expect(held(name, { name: cleaned })).toBe("dietary claim");
  });

  it("leaves no empty brackets where the count was", () => {
    expect(
      checkAnswer(
        store("CASE (6/1)", "kom"),
        answer({ brand: "", name: "Čaše (6/1)", size: "6 kom" }),
        "6 kom",
      ),
    ).toMatchObject({ name: "Čaše" });
  });

  it("accepts a size our rules did not find", () => {
    expect(held("JOG 150 G DUKAT", {}, "")).toBeNull();
  });
});

describe("retailer ranges and German pairs", () => {
  it.each([
    ["unit", "ca.3-6,8 kg", "3 kg"],
    ["quantity", "400 g do 600 g", "0.5 kg"],
    ["name", "Guska 3 \u2013 6 kg", "3000 g"],
  ])("holds exact weights from a range in %s", (field, value, size) => {
    const rows = store("Guska").map((row) => ({ ...row, [field]: value }));
    expect(checkAnswer(rows, answer({ name: "Guska", size }), "").held).toBe(
      "weight range",
    );
  });

  it.each(["1PAAR", "1 Paar", "2 Paare"])("holds pieces for %s", (pair) => {
    expect(held("Ulošci " + pair, { name: "Ulošci", size: "2 kom" }, "")).toBe(
      "pair count",
    );
  });

  it("keeps a translated pair and ordinary weights", () => {
    expect(
      held("Ulošci 1 Paar", { name: "Ulošci 1 par", size: "" }, ""),
    ).toBeNull();
    expect(held("Jogurt 150 g", {})).toBeNull();
    expect(
      checkAnswer(
        store("Guska", "ca.3-6 kg"),
        answer({ name: "Guska", size: "" }),
        "",
      ).held,
    ).toBeNull();
  });
});

it("checks fixed weights in the title and allows the original range", () => {
  const title = "Guska 3-6,8 kg";
  expect(held(title, { name: "Guska 3 kg", size: "" }, "")).toBe(
    "weight range",
  );
  expect(held(title, { name: title, size: "" }, "")).toBeNull();
});

it("allows a separately confirmed pack with a pet weight range", () => {
  expect(
    held("Hrana za pse 3-6 kg, 150 g", { name: "Hrana za pse 3-6 kg" }),
  ).toBeNull();
});

it("keeps a translated plural pair count", () => {
  expect(
    held("Ulošci 7 Paar", { name: "Ulošci 7 pari", size: "" }, ""),
  ).toBeNull();
});

it.each([
  ["HRANA ZA PSE 3-6 KG, 150 G", "Hrana za pse 3-6 kg"],
  ["Hrana za pse 3 - 6kg, 150 g", "Hrana za pse 3-6 kg"],
  ["Hrana za pse 3.5 do 6 KG, 150 g", "Hrana za pse 3,5-6 kg"],
])("accepts equivalent ranges in %s", (source, name) => {
  expect(held(source, { name })).toBeNull();
});

it.each(["3-5 kg", "3-6 g", "6-3 kg"])(
  "holds a changed range even with a confirmed pack weight (%s)",
  (range) => {
    expect(
      held("HRANA ZA PSE 3-6 KG, 150 G", { name: "Hrana za pse " + range }),
    ).toBe("weight range");
  },
);

it.each(["1-2 Paar", "1 do 2 Paare", "1 \u2013 2 Paar"])(
  "holds a single endpoint of %s",
  (range) => {
    expect(
      held("Ulošci " + range, { name: "Ulošci 2 para", size: "" }, ""),
    ).toBe("pair count");
  },
);

it.each([
  ["1-Paar", "1 par"],
  ["1-2 Paar", "1-2 para"],
])("keeps the full count in %s", (source, shown) => {
  expect(
    held("Ulošci " + source, { name: "Ulošci " + shown, size: "" }, ""),
  ).toBeNull();
});

it("compares hosiery shorthand with German pairs without rewriting the title", () => {
  const sources = [...store("Čarape 2P"), ...store("Socken 2 Paar")];
  const name = "Čarape 2P";
  expect(checkAnswer(sources, answer({ name, size: "" }), "")).toMatchObject({
    held: null,
    name,
  });
  expect(checkAnswer(sources, answer({ name, size: "2 kom" }), "").held).toBe(
    "pair count",
  );
  expect(held("Ulošci 2 Paar", { name: "Ulošci 2P", size: "" }, "")).toBe(
    "pair count",
  );
});

describe("approximate sizes in saved titles", () => {
  it.each([
    ["Sir ementaler, cca 300 g", "0.3 kg"],
    ["Pečeni svinjski but, cca. 1 kg", "1 kg"],
    ["Kiseli kupus glavica, cca 1 kg", "1 kg"],
    ["Svježi jadranski oslić s glavom, cca 500 g", "0.5 kg"],
    ["Sir (cca 300 g)", "0.3 kg"],
    ["Jogurt oko 0,5 l", "0.5 l"],
    ["Sir 300 g cca.", "0.3 kg"],
    ["Sir približno 300 g", "0.3 kg"],
    ["Sir cca (300 g)", "0.3 kg"],
    ["Sir ca 300 g", "0.3 kg"],
    ["Sir prosječno 300 g", "0.3 kg"],
    ["Škarpina svježa ca. 850g", "0.85 kg"],
    ["Gumice za kosu cca 50 kom", "50 kom"],
  ])("keeps the estimate in %s", (name, size) => {
    expect(
      checkAnswer(store(name), answer({ name, size }), size),
    ).toMatchObject({
      held: null,
      name,
    });
  });

  it.each([
    ["Sir 300 g", "Sir"],
    ["Sir (300 g)", "Sir"],
    ["Sir cca 300 g, 300 g", "Sir cca 300 g"],
    ["Sir 300 g, cca 300 g", "Sir, cca 300 g"],
    ["Sir Barocca 300 g", "Sir Barocca"],
    ["Jogurt Ca 300 g", "Jogurt Ca"],
    ["Jogurt 300 g Ca", "Jogurt Ca"],
    ["Krema za oko 300 g", "Krema za oko"],
  ])("removes only the matching exact amount in %s", (name, expected) => {
    expect(
      checkAnswer(store(name), answer({ name, size: "300 g" }), "0.3 kg"),
    ).toMatchObject({
      held: null,
      name: expected,
    });
  });
});
