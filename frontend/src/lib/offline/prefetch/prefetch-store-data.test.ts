import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { prefetchStoreData } from "@/lib/offline/prefetch/prefetch-store-data";

afterEach(() => vi.unstubAllGlobals());

function spyOnPrefetch() {
  const queryClient = new QueryClient();
  const prefetch = vi
    .spyOn(queryClient, "prefetchQuery")
    .mockResolvedValue(undefined);

  return { queryClient, prefetch };
}

describe("prefetchStoreData", () => {
  it("saves the store list, hours and chains, refreshed at most daily", async () => {
    const { queryClient, prefetch } = spyOnPrefetch();

    await prefetchStoreData(queryClient);

    expect(prefetch.mock.calls.map(([options]) => options.queryKey)).toEqual([
      ["cijene", "store-directory"],
      ["cijene", "store-hours"],
      ["cijene", "chains"],
    ]);
    for (const [options] of prefetch.mock.calls) {
      expect(options.staleTime).toBe(24 * 60 * 60 * 1000);
    }
  });

  it("downloads nothing when the person asked the browser to save data", async () => {
    vi.stubGlobal("navigator", {
      ...navigator,
      connection: { saveData: true },
    });
    const { queryClient, prefetch } = spyOnPrefetch();

    await prefetchStoreData(queryClient);

    expect(prefetch).not.toHaveBeenCalled();
  });
});
