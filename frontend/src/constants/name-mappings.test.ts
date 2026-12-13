import { existsSync } from "node:fs";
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
