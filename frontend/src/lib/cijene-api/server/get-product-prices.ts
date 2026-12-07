import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import {
  storePricesResponseSchema,
  type StorePricesResponse,
} from "@/lib/cijene-api/schemas";
import { fetchOwnStorePrices } from "@/lib/cijene-api/server/own-prices";
import {
  SERVER_LOOKUP_REVALIDATE_SECONDS,
  type FetchedLookup,
} from "@/lib/cijene-api/server/server-lookup-cache";

const SERVER_PRICES_TIMEOUT_MS = 5000;

// A failure or a bad shape throws and is never stored, so one timeout does not hide prices for an hour.
const lookUpCachedPrices = unstable_cache(
  async (ean: string): Promise<FetchedLookup<StorePricesResponse>> => {
    // The page waits for this before sending HTML, and the browser can fetch it instead.
    const response = await fetchOwnStorePrices(
      { eans: ean },
      SERVER_PRICES_TIMEOUT_MS,
    );

    return {
      data: storePricesResponseSchema.parse(response.data),
      fetchedAt: Date.now(),
    };
  },
  ["cijene-server-product-prices"],
  { revalidate: SERVER_LOOKUP_REVALIDATE_SECONDS },
);

/** Null on any failure, so the page still renders and the browser fetches the prices itself. */
export const getServerProductPrices = cache(
  async (ean: string): Promise<FetchedLookup<StorePricesResponse> | null> => {
    try {
      return await lookUpCachedPrices(ean);
    } catch {
      return null;
    }
  },
);
