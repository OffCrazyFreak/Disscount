import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { createExpiringKeySet } from "@/lib/expiring-key-set";
import { CijeneApiError } from "@/lib/cijene-api/errors";
import {
  productResponseSchema,
  upstreamProductResponseSchema,
  type ProductResponse,
  type UpstreamProductResponse,
} from "@/lib/cijene-api/schemas";
import {
  SERVER_LOOKUP_REVALIDATE_SECONDS,
  type FetchedLookup,
} from "@/lib/cijene-api/server/server-lookup-cache";
import {
  fetchOwnProduct,
  fetchOwnSearchVersion,
} from "@/lib/cijene-api/server/backend/own-prices";

type ServerLookup<TProduct> =
  | { status: "found"; product: TProduct; fetchedAt: number }
  | { status: "missing" }
  | { status: "unavailable" };

export type ServerProductResult = ServerLookup<ProductResponse>;

// A miss may be a product upstream adds soon, so it is trusted for minutes rather than the hour a find is.
function missedProducts(rebuiltAt: string | null) {
  const ttlMs = rebuiltAt === null ? 15_000 : 10 * 60 * 1000;
  return { rebuiltAt, ...createExpiringKeySet(ttlMs, 10_000) };
}

let missingProducts = missedProducts(null);

/** Whether a recent lookup already found no such product, so a page can skip work for it. */
export function isKnownMissingProduct(ean: string): boolean {
  return missingProducts.has(ean);
}

// A product may return to a store within the hour, so the cached news that none offers it is trusted only briefly.
const NOT_OFFERED_TRUST_MS = 60 * 1000;

async function lookUpProduct(
  ean: string,
): Promise<FetchedLookup<UpstreamProductResponse>> {
  const response = await fetchOwnProduct(ean);

  // The wire shape keeps prices as text, so the cache stores plain JSON and barcode search can reuse it.
  return {
    data: upstreamProductResponseSchema.parse(response.data),
    fetchedAt: Date.now(),
  };
}

// A 404, an outage or a bad shape throws, and a rejected lookup is never stored for the hour.
const lookUpCachedProduct = unstable_cache(
  (ean: string, _rebuiltAt: string) => lookUpProduct(ean),
  ["cijene-server-product"],
  { revalidate: SERVER_LOOKUP_REVALIDATE_SECONDS },
);

const searchVersion = cache(fetchOwnSearchVersion);
const FIRST_REBUILD_WAIT_MS = 60 * 1000;

async function productCacheKey() {
  const version = await searchVersion().catch(() => null);
  if (!version) return null;
  if (version.data.current) return version.data.rebuiltAt;

  // Bound repeat calls to the hosted API until the first local rebuild supplies its own key.
  if (version.data.rebuiltAt === "none") {
    return `before-first-rebuild:${Math.floor(Date.now() / FIRST_REBUILD_WAIT_MS)}`;
  }

  return null;
}

async function lookUpCurrentProduct(
  ean: string,
  rebuiltAt: string,
): Promise<FetchedLookup<UpstreamProductResponse>> {
  const cached = await lookUpCachedProduct(ean, rebuiltAt);
  const isTrusted =
    cached.data.chains.length > 0 ||
    Date.now() - cached.fetchedAt < NOT_OFFERED_TRUST_MS;

  return isTrusted ? cached : lookUpProduct(ean);
}

/** An outage is kept apart from a 404, so a blip never turns a real product into a not-found page. */
export const getServerProductData = cache(
  async (ean: string): Promise<ServerLookup<UpstreamProductResponse>> => {
    const rebuiltAt = await productCacheKey();
    if (missingProducts.rebuiltAt !== rebuiltAt) {
      missingProducts = missedProducts(rebuiltAt);
    }
    const misses = missingProducts;
    if (misses.has(ean)) return { status: "missing" };

    try {
      // During a rebuild the old version can describe both an obsolete price and an obsolete 404.
      const { data, fetchedAt } = await (rebuiltAt
        ? lookUpCurrentProduct(ean, rebuiltAt)
        : lookUpProduct(ean));

      return { status: "found", product: data, fetchedAt };
    } catch (error) {
      if (error instanceof CijeneApiError && error.status === 404) {
        misses.add(ean);
        return { status: "missing" };
      }

      return { status: "unavailable" };
    }
  },
);

export const getServerProduct = cache(
  async (ean: string): Promise<ServerProductResult> => {
    const result = await getServerProductData(ean);
    if (result.status !== "found") return result;

    const parsed = productResponseSchema.safeParse(result.product);

    return parsed.success
      ? { status: "found", product: parsed.data, fetchedAt: result.fetchedAt }
      : { status: "unavailable" };
  },
);
