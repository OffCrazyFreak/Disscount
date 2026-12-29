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
