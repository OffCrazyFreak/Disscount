import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { beforeEach, expect, it, vi } from "vitest";

import { server } from "@/test/msw-server";

// Named .tsx only for the jsdom project, as these reads run in the browser.

const API = "https://api.example";
const headers = { "Access-Control-Allow-Origin": "*" };

beforeEach(() => {
  vi.resetModules();
});

it("names the rebuild from the second read on, without holding the first one up", async () => {
  vi.stubEnv("NEXT_PUBLIC_PRICE_API_URL", API);
  const chains: string[] = [];
  let checks = 0;
  server.use(
    http.get(`${API}/v1/search/version`, () => {
      checks += 1;
      return HttpResponse.json(
        { rebuiltAt: "2026-12-24 04:57+01", current: true },
        { headers },
      );
    }),
    http.get(`${API}/v1/chains`, ({ request }) => {
      chains.push(new URL(request.url).search);
      return HttpResponse.json(
        { items: [], meta: { version: "1" } },
        { headers },
      );
    }),
  );
  const { chainsQueryOptions } = await import("@/lib/cijene-api/query-hooks");
  const client = new QueryClient();
  function read() {
    return client.fetchQuery({ ...chainsQueryOptions(), staleTime: 0 });
  }

  await read();
  await vi.waitFor(() => expect(client.isFetching()).toBe(0));
  await read();

  expect(chains).toEqual(["", "?v=2026-12-24+04%3A57%2B01&f=3"]);
  expect(checks).toBe(1);
});

async function addressAfter(version: { rebuiltAt: string; current: boolean }) {
  vi.stubEnv("NEXT_PUBLIC_PRICE_API_URL", API);
  server.use(
    http.get(`${API}/v1/search/version`, () =>
      HttpResponse.json(version, { headers }),
    ),
  );
  const { keptAddress } = await import("@/lib/cijene-api/price-rebuild");
  const { CIJENE_QUERY_KEYS } = await import("@/lib/cijene-api/keys");
  const client = new QueryClient();
  client.setQueryData(CIJENE_QUERY_KEYS.searchVersion, "yesterday");

  const first = keptAddress(client);
  await vi.waitFor(() =>
    expect(client.getQueryData(CIJENE_QUERY_KEYS.searchVersion)).toBe(
      version.rebuiltAt,
    ),
  );

  const next = keptAddress(client);
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now + 6 * 60 * 1000);
  const later = keptAddress(client);
  clock.mockRestore();

  return { first, next, later };
}

it("never names a rebuild saved earlier, whose old prices Cloudflare may still hold", async () => {
  expect(await addressAfter({ rebuiltAt: "today", current: true })).toEqual({
    first: {},
    next: { v: "today", f: "3" },
    later: {},
  });
});

it("bypasses previously cached URLs while an import waits for its rebuild", async () => {
  expect(await addressAfter({ rebuiltAt: "morning", current: false })).toEqual({
    first: {},
    next: { v: expect.stringMatching(/^pending-\d+$/) },
    later: {},
  });
});

it("asks for no rebuild without a price address", async () => {
  vi.stubEnv("NEXT_PUBLIC_PRICE_API_URL", "");
  const { keptAddress } = await import("@/lib/cijene-api/price-rebuild");

  expect(keptAddress(new QueryClient())).toEqual({});
});

it("invalidates saved unit prices when the same rebuild becomes outdated", async () => {
  vi.stubEnv("NEXT_PUBLIC_PRICE_API_URL", API);
  server.use(
    http.get(`${API}/v1/search/version`, () =>
      HttpResponse.json({ rebuiltAt: "morning", current: false }, { headers }),
    ),
  );
  const { keptAddress } = await import("@/lib/cijene-api/price-rebuild");
  const { CIJENE_QUERY_KEYS } = await import("@/lib/cijene-api/keys");
  const client = new QueryClient();
  const key = [...CIJENE_QUERY_KEYS.productSearchPagesRoot, "sugar"];
  client.setQueryData(CIJENE_QUERY_KEYS.searchVersion, "morning");
  client.setQueryData(key, { pages: [{ rebuiltAt: "morning" }] });
  keptAddress(client);
  await vi.waitFor(() =>
    expect(client.getQueryState(key)?.isInvalidated).toBe(true),
  );
});

it("invalidates cold product details when the first version check reports stale prices", async () => {
  vi.stubEnv("NEXT_PUBLIC_PRICE_API_URL", API);
  server.use(
    http.get(`${API}/v1/search/version`, () =>
      HttpResponse.json({ rebuiltAt: "morning", current: false }, { headers }),
    ),
  );
  const { keptAddress } = await import("@/lib/cijene-api/price-rebuild");
  const { CIJENE_QUERY_KEYS } = await import("@/lib/cijene-api/keys");
  const client = new QueryClient();
  const key = CIJENE_QUERY_KEYS.productByEan("8594000235132");
  client.setQueryData(key, { quantity: "25", unit: "kg" });
  keptAddress(client);
  await vi.waitFor(() =>
    expect(client.getQueryState(key)?.isInvalidated).toBe(true),
  );
  expect(keptAddress(client).v).toMatch(/^pending-/);
});
