import { NextRequest } from "next/server";
import { z } from "zod";
import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import {
  locationPricesResponseSchema,
  storePricesResponseSchema,
  type StorePrice,
} from "@/lib/cijene-api/schemas";
import {
  createPriceCache,
  type IPriceCache,
} from "@/lib/cijene-api/location-prices/price-cache";
import { loadLocationPrices } from "@/lib/cijene-api/location-prices/load-location-prices";
import { fetchOwnStorePrices } from "@/lib/cijene-api/server/own-prices";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";
import { readListParam } from "@/utils/format/generic";

// Keyed by the search rebuild too, so an hour old is current unless an import came since.
const priceCache = createPriceCache({
  ttlMs: 60 * 60 * 1000,
  maxEntries: 5_000,
  maxPrices: 250_000,
});

// A request without the browser's rebuild cannot tell an entry from before an import apart, so it is never cached.
const NO_CACHE: IPriceCache = { get: () => undefined, set: () => undefined };

// The backend's own limit for one request, checked here so a longer list never becomes a cache key.
const MAX_KEYS = 300;

// A country-wide answer for 50 widely sold products has 272,000 prices (dev, 2026-12-23), so a page of 100 goes in two.
const COUNTRY_WIDE_KEYS = 50;

const paramsSchema = z.object({
  eans: z.array(z.string().max(50)).min(1).max(MAX_KEYS),
  chains: z.array(z.string().max(50)).min(1).max(50),
  cities: z.array(z.string().max(100)).min(1).max(1000),
});

/** The price backend takes one city per request, so this route decides how to spend requests on it. */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  // Sorted, so the same search always lands on the same cache entries.
  const parsed = paramsSchema.safeParse({
    eans: readListParam(searchParams, "eans", { legacyCsv: true }).sort(),
    chains: readListParam(searchParams, "chains", { legacyCsv: true }).sort(),
    cities: readListParam(searchParams, "city"),
  });

  if (!parsed.success) {
    return proxyProblem("bad_request", request);
  }

  const { cities } = parsed.data;
  const eans = parsed.data.eans.join(",");
  const chains = parsed.data.chains.join(",");
  // The browser's rebuild, learnt from the backend, so an entry under it was fetched after that import.
  const rebuiltAt = (searchParams.get("v") ?? "").slice(0, 40);

  async function fetchPage(keys: string, city?: string) {
    const response = await fetchOwnStorePrices({ eans: keys, chains, city });

    return storePricesResponseSchema.parse(response.data).store_prices;
  }

  async function fetchStorePrices(city?: string) {
    if (city) return fetchPage(eans, city);

    const rows: StorePrice[] = [];
    const keys = eans.split(",");

    // One after another, so the backend never holds two halves of one page at once.
    for (let start = 0; start < keys.length; start += COUNTRY_WIDE_KEYS) {
      const page = keys.slice(start, start + COUNTRY_WIDE_KEYS).join(",");
      for (const row of await fetchPage(page)) rows.push(row);
    }

    return rows;
  }

  return withCijeneRoute(
    request,
    "location prices",
    locationPricesResponseSchema,
    async () => ({
      data: await loadLocationPrices(
        { eans, chains, cities, rebuiltAt },
        fetchStorePrices,
        rebuiltAt ? priceCache : NO_CACHE,
      ),
    }),
  );
}
