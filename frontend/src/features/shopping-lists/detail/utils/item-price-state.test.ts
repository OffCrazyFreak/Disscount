import { describe, expect, it } from "vitest";

import {
  itemPriceState,
  lookupPriceState,
} from "@/features/shopping-lists/detail/utils/item-price-state";
import { httpError } from "@/test/backend/http-error";

type Lookup = Parameters<typeof lookupPriceState>[0];

function lookup(overrides: Partial<Lookup> = {}): Lookup {
  return {
    status: "pending",
    fetchStatus: "fetching",
    error: null,
    errorUpdatedAt: 0,
    ...overrides,
  };
}

describe("lookupPriceState", () => {
  it("is loading while the first lookup runs", () => {
    expect(lookupPriceState(lookup(), undefined)).toBe("loading");
  });

  it("is offline when React Query paused a lookup it could not send", () => {
    expect(lookupPriceState(lookup({ fetchStatus: "paused" }), undefined)).toBe(
      "offline",
    );
  });

  it("has no prices for an EAN upstream answers 404 for, and failed for anything else", () => {
    const settled = { status: "error", fetchStatus: "idle" } as const;

    expect(
      lookupPriceState(
        lookup({ ...settled, error: httpError(404) }),
        undefined,
      ),
    ).toBe("noPrices");
    expect(
      lookupPriceState(
        lookup({ ...settled, error: httpError(500) }),
        undefined,
      ),
    ).toBe("failed");
  });

  it("keeps the last answer while a retry after an error runs, even a paused one", () => {
    const retrying = { status: "error", errorUpdatedAt: 1 } as const;

    expect(
      lookupPriceState(
        lookup({ ...retrying, fetchStatus: "paused" }),
        "noPrices",
      ),
    ).toBe("noPrices");
    expect(
      lookupPriceState(
        lookup({ ...retrying, fetchStatus: "fetching" }),
        undefined,
      ),
    ).toBe("failed");
  });
});

describe("itemPriceState", () => {
  it("is ready for a bought item, whatever its lookup says", () => {
    expect(itemPriceState(true, "failed", undefined)).toBe("ready");
  });

  it("follows the saved store prices once they arrive", () => {
    expect(itemPriceState(false, "failed", { konzum: 1.29 })).toBe("ready");
    expect(itemPriceState(false, "loading", {})).toBe("noPrices");
  });

  it("follows the lookup until then", () => {
    expect(itemPriceState(false, "offline", undefined)).toBe("offline");
    expect(itemPriceState(false, undefined, undefined)).toBe("loading");
  });
});
