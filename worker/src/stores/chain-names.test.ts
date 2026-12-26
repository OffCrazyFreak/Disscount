import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

describe("chain-names.json", () => {
  it("matches the shared contract, so the web app uses the same names", () => {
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
