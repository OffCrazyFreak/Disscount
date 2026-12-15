import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { beforeAll, describe, expect, it } from "vitest";

import { TAXONOMY } from "../catalogue/taxonomy.js";

import { currentGuesses, loadTypeModel, type ITypeModel } from "./model.js";

interface IParityRow {
  row: {
    key: string;
    names: string[];
    brand: string | null;
    chain_categories: string[] | null;
    chains: string | null;
  };
  top: [string, number][];
}

// 1,000 random products and synthetic names with Croatian letters, Python-only whitespace, emoji and odd units, scored
// by scikit-learn on the same int8 weights (export_model.py in the #844 labelling run).
const parity = gunzipSync(
  readFileSync(
    new URL("../../test/fixtures/type-model-parity.jsonl.gz", import.meta.url),
  ),
)
  .toString("utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line) as IParityRow);

let model: ITypeModel;

beforeAll(() => {
  model = loadTypeModel();
});

describe("type model", () => {
  it("scores every fixture product as scikit-learn does", () => {
    const mismatches = parity.flatMap(({ row, top }) => {
      const guesses = model.guess(
        {
          names: row.names,
          brand: row.brand,
          chainCategories: row.chain_categories,
          chains: row.chains,
        },
        top.length,
      );
      const same = guesses.every(
        (guess, i) =>
          guess.type === top[i]![0] &&
          Math.abs(guess.probability - top[i]![1]) < 1e-6,
      );

      return same
        ? []
        : [
            {
              key: row.key,
              expected: top.slice(0, 3),
              got: guesses.slice(0, 3),
            },
          ];
    });

    expect(mismatches).toEqual([]);
  });

  it("returns the asked number of guesses, most likely first", () => {
    const guesses = model.guess(
      {
        names: ["Dukat svježe mlijeko 2,8% m.m. 1 l"],
        brand: "Dukat",
        chainCategories: [],
        chains: "konzum",
      },
      15,
    );

    expect(guesses).toHaveLength(15);
    expect(guesses[0]!.probability).toBeGreaterThanOrEqual(
      guesses[14]!.probability,
    );
  });

  it("knows only types the bundled taxonomy has or has merged", () => {
    const known = new Set([
      ...TAXONOMY.aisles.flatMap((aisle) => aisle.types.map((type) => type.id)),
      ...Object.keys(TAXONOMY.merged),
    ]);
    const all = model.guess(
      { names: ["mlijeko"], brand: null, chainCategories: [], chains: null },
      1_000,
    );

    expect(all.filter((guess) => !known.has(guess.type))).toEqual([]);
  });

  it("adds a merged type's probability to the type it was merged into", () => {
    const fake: ITypeModel = {
      guess: () => [
        { type: "milk", probability: 0.4 },
        { type: "kefir-buttermilk", probability: 0.3 },
        { type: "yogurt", probability: 0.3 },
      ],
    };
    const row = {
      names: ["KEFIR 1L"],
      brand: null,
      chainCategories: [],
      chains: null,
    };

    expect(currentGuesses(fake, row, 2)).toEqual([
      { type: "yogurt", probability: 0.6 },
      { type: "milk", probability: 0.4 },
    ]);
  });
});
