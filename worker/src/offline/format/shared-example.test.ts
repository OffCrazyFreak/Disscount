import { readFileSync, writeFileSync } from "node:fs";

import { expect, it } from "vitest";

import { chainBlock, type IExampleChain } from "../../../test/chain-block.js";

import { encodePrices } from "./encode-prices.js";

const PATH = new URL(
  "../../../../contracts/offline-prices.json",
  import.meta.url,
);

// The web app reads the same example (find-prices.test.ts), so a changed layout fails on one side until both follow.
// A layout old phones cannot read needs a new PRICES_FORM; then write the example anew with UPDATE_EXAMPLE=1.
it("writes the example both sides agree on", () => {
  const example = JSON.parse(readFileSync(PATH, "utf8")) as {
    chains: IExampleChain[];
    file: string;
  };
  const file = Buffer.from(
    encodePrices(example.chains.map(chainBlock)),
  ).toString("base64");

  if (process.env.UPDATE_EXAMPLE) {
    writeFileSync(PATH, `${JSON.stringify({ ...example, file }, null, 2)}\n`);
  }

  expect(file).toBe(process.env.UPDATE_EXAMPLE ? file : example.file);
});
