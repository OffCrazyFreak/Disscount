import { describe, expect, it } from "vitest";

import { extractPinnedStoreChainCodes } from "@/lib/watchlist/watchlist-grouping-utils";
import { isPinnedChain } from "@/utils/geo/pinned-stores";

import cases from "../../../../contracts/pinned-chain-cases.json";

const CHAINS = ["konzum", "spar", "trgovina-krk"];

// The price worker finds alerts for the same chains, so its test reads these cases too (worker/src/alerts).
describe("pinned chains", () => {
  it.each(cases)("$stores stands for $pinned", ({ stores, pinned }) => {
    const names = extractPinnedStoreChainCodes(
      stores.map((storeName) => ({
        id: storeName,
        userId: "user",
        storeApiId: storeName,
        storeName,
      })),
    );
    const chains = names.length
      ? CHAINS.filter((chain) => isPinnedChain(chain, names))
      : CHAINS;

    expect(chains).toEqual(pinned);
  });
});
