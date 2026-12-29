import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { pinnedChains } from "./pinned-chains.js";

const CHAINS = ["konzum", "spar", "trgovina-krk"];

// The app decides which chains count from the same cases (frontend/src/utils/geo/pinned-stores.test.ts).
const cases = JSON.parse(
  await readFile(
    new URL("../../../contracts/pinned-chain-cases.json", import.meta.url),
    "utf8",
  ),
) as { stores: string[]; pinned: string[] }[];

describe("pinnedChains", () => {
  it.each(cases)("$stores stands for $pinned", ({ stores, pinned }) => {
    expect(pinnedChains(CHAINS, stores)).toEqual(pinned);
  });
});
