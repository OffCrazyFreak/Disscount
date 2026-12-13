import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { storeNamesMap } from "./name-mappings";

describe("storeNamesMap", () => {
  it("has a logo file for every chain", () => {
    const missing = Object.keys(storeNamesMap).filter(
      (chain) => !existsSync(path.join("public/store-chains", `${chain}.png`)),
    );

    expect(missing).toEqual([]);
  });
});

describe("chain-names.json", () => {
  it("matches the shared contract, so the price worker uses the same names", () => {
    const contract = readFileSync(
      new URL("../../../contracts/chain-names.json", import.meta.url),
      "utf8",
    );
    const copy = readFileSync(
      new URL("./chain-names.json", import.meta.url),
      "utf8",
    );

    expect(copy, "run node scripts/sync-chain-names.mjs").toBe(contract);
  });
});
